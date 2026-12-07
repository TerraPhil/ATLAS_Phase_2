"""
Metadata extraction from images including EXIF, IPTC, XMP, GPS, and dates.
"""

from datetime import datetime
import math
from pathlib import Path
import re
from typing import Any

from PIL import Image
from PIL.ExifTags import GPSTAGS, IFD
from PIL.IptcImagePlugin import getiptcinfo


def _gps_component_to_float(value: Any) -> float:
    """
    Convert one EXIF GPS component into a float.

    Handles:
    - integers/floats
    - Pillow IFDRational values
    - strings such as "1176/100" or "11.76"
    """
    if value is None:
        raise ValueError("GPS component is missing.")

    if isinstance(value, bytes):
        value = value.decode("ascii", "ignore").strip()

    if hasattr(value, "numerator") and hasattr(value, "denominator"):
        denominator = float(value.denominator)

        if denominator == 0:
            raise ValueError("GPS rational has a zero denominator.")

        return float(value.numerator) / denominator

    text = str(value).strip()

    if "/" in text:
        numerator, denominator = text.split("/", 1)
        denominator = float(denominator)

        if denominator == 0:
            raise ValueError("GPS rational has a zero denominator.")

        return float(numerator) / denominator

    return float(text)


def _normalize_gps_ref(ref: Any) -> str | None:
    """
    Normalize EXIF hemisphere references to N, S, E, or W.
    """
    if ref is None:
        return None

    if isinstance(ref, bytes):
        ref = ref.decode("ascii", "ignore")

    ref = str(ref).strip().upper()

    ref_map = {
        "NORTH": "N",
        "SOUTH": "S",
        "EAST": "E",
        "WEST": "W",
    }

    ref = ref_map.get(ref, ref)

    if ref and ref[0] in {"N", "S", "E", "W"}:
        return ref[0]

    return None


def get_decimal_from_dms(
    dms: Any,
    ref: Any = None,
    axis: str | None = None,
) -> float | None:
    """
    Convert EXIF GPS data into signed decimal degrees.

    Handles:
    - Pillow IFDRational tuples
    - numeric tuples/lists
    - decimal degrees
    - semicolon-delimited strings such as "6; 15; 11.76"
    - formatted strings such as 6° 15' 11.76" N
    """
    if dms is None:
        return None

    normalized_ref = _normalize_gps_ref(ref)

    try:
        if isinstance(dms, bytes):
            dms = dms.decode("ascii", "ignore")

        if isinstance(dms, str):
            # Capture a hemisphere embedded in the coordinate string.
            embedded_ref = re.search(r"\b([NSEW])\b", dms.upper())

            if normalized_ref is None and embedded_ref:
                normalized_ref = embedded_ref.group(1)

            # Extract decimals and rational values regardless of separators.
            tokens = re.findall(
                r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)"
                r"(?:/[-+]?(?:\d+(?:\.\d*)?|\.\d+))?",
                dms,
            )

            parts = [
                _gps_component_to_float(token)
                for token in tokens
            ]

        elif isinstance(dms, (tuple, list)):
            parts = [
                _gps_component_to_float(part)
                for part in dms
            ]

        else:
            parts = [_gps_component_to_float(dms)]

        if not parts:
            return None

        if len(parts) == 1:
            # Already expressed as decimal degrees.
            decimal = parts[0]

        elif len(parts) == 2:
            # Degrees and decimal minutes.
            degrees, minutes = parts

            decimal = abs(degrees) + (minutes / 60.0)

            if degrees < 0:
                decimal = -decimal

        else:
            # Degrees, minutes, and seconds.
            degrees, minutes, seconds = parts[:3]

            decimal = (
                abs(degrees)
                + (minutes / 60.0)
                + (seconds / 3600.0)
            )

            if degrees < 0:
                decimal = -decimal

        # Hemisphere reference determines the final sign.
        if normalized_ref in {"S", "W"}:
            decimal = -abs(decimal)

        elif normalized_ref in {"N", "E"}:
            decimal = abs(decimal)

        elif len(parts) > 1 and decimal >= 0:
            # DMS without a hemisphere is ambiguous.
            return None

        if not math.isfinite(decimal):
            return None

        if axis == "latitude" and not -90 <= decimal <= 90:
            return None

        if axis == "longitude" and not -180 <= decimal <= 180:
            return None

        # Six decimal places is approximately decimeter-level precision.
        return round(decimal, 6)

    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _decode_metadata_value(value: Any) -> str:
    """
    Decode IPTC/EXIF metadata values into clean strings.
    """
    if value is None:
        return ""

    if isinstance(value, bytes):
        return value.decode("utf-8", "ignore").strip()

    if isinstance(value, str):
        return value.strip()

    if isinstance(value, list):
        decoded = [_decode_metadata_value(v) for v in value]
        return ", ".join([d for d in decoded if d])

    return str(value).strip()


def _decode_xp_field(value: Any) -> str:
    """
    Decode Windows XP EXIF string fields like XPTitle and XPSubject.
    These are often UTF-16LE encoded tuples/bytes.
    """
    if value is None:
        return ""

    try:
        if isinstance(value, tuple):
            value = bytes(value)

        if isinstance(value, bytes):
            return value.decode("utf-16le", "ignore").replace("\x00", "").strip()

        return str(value).strip()

    except Exception:
        return ""


def _extract_first_xmp_value(raw_xmp: str, patterns: list[str]) -> str:
    """
    Extract the first usable value from XMP text using regex patterns.

    This is intentionally lightweight because we only need fallback creator /
    copyright fields and do not need full XMP parsing here.
    """
    if not raw_xmp:
        return ""

    for pattern in patterns:
        match = re.search(
            pattern,
            raw_xmp,
            flags=re.IGNORECASE | re.DOTALL,
        )

        if not match:
            continue

        value = match.group(1)

        # XMP values may contain nested rdf:li tags or other XML tags.
        value = re.sub(r"<[^>]+>", " ", value)
        value = re.sub(r"\s+", " ", value).strip()

        if value:
            return value

    return ""


def normalize_copyright_notice(value: str | None) -> str:
    """
    Normalize copyright metadata into a displayable watermark string.
    Defaults to George Steinmetz when no usable metadata value exists.
    """
    value = _decode_metadata_value(value)

    if not value:
        return "© George Steinmetz"

    lowered = value.lower()

    if "©" in value or "copyright" in lowered:
        return value

    return f"© {value}"


def get_watermark_text(metadata: dict[str, Any]) -> str:
    """
    Choose the watermark text from copyright/creator metadata.
    """
    for key in [
        "copyright_notice",
        "copyright",
        "creator",
        "artist",
        "credit",
    ]:
        value = metadata.get(key)
        if value:
            return normalize_copyright_notice(value)

    return "© George Steinmetz"


def _parse_exif_datetime(value: Any) -> datetime | None:
    """
    Parse common EXIF datetime formats:
    - 'YYYY:MM:DD HH:MM:SS'
    - 'YYYY-MM-DD HH:MM:SS'
    - 'YYYY:MM:DD'
    - 'YYYY-MM-DD'
    """
    if not value:
        return None

    if isinstance(value, (bytes, bytearray)):
        value = value.decode("utf-8", errors="ignore")

    value = str(value).strip()

    for fmt in (
        "%Y:%m:%d %H:%M:%S",
        "%Y-%m-%d %H:%M:%S",
        "%Y:%m:%d",
        "%Y-%m-%d",
    ):
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            pass

    return None


def _parse_iptc_datetime(
    date_val: Any,
    time_val: Any = None,
) -> datetime | None:
    """
    Parse IPTC Date Created (Tag 2:55) and optional Time Created (Tag 2:60).

    IPTC Date format: 'CCYYMMDD' or 'YYYY-MM-DD'
    IPTC Time format: 'HHMMSS±HHMM' or 'HHMMSS' or 'HH:MM:SS'
    """
    if not date_val:
        return None

    if isinstance(date_val, (bytes, bytearray)):
        date_str = date_val.decode("utf-8", errors="ignore").strip()
    else:
        date_str = str(date_val).strip()

    if not date_str:
        return None

    time_str = ""
    if time_val:
        if isinstance(time_val, (bytes, bytearray)):
            time_str = time_val.decode("utf-8", errors="ignore").strip()
        else:
            time_str = str(time_val).strip()

    date_digits = re.sub(r"[^0-9]", "", date_str)
    time_digits = re.sub(r"[^0-9]", "", time_str)[:6] if time_str else ""

    if len(date_digits) == 8:
        try:
            year = int(date_digits[:4])
            month = int(date_digits[4:6])
            day = int(date_digits[6:8])

            hour, minute, second = 0, 0, 0
            if len(time_digits) >= 6:
                hour = int(time_digits[:2])
                minute = int(time_digits[2:4])
                second = int(time_digits[4:6])
            elif len(time_digits) >= 4:
                hour = int(time_digits[:2])
                minute = int(time_digits[2:4])
            elif len(time_digits) >= 2:
                hour = int(time_digits[:2])

            return datetime(year, month, day, hour, minute, second)
        except (ValueError, TypeError):
            pass

    return None


def _parse_xmp_datetime(value: Any) -> datetime | None:
    """
    Parse ISO-8601 XMP datetime strings, e.g.
    '2023-08-15T10:30:00', '2023-08-15T10:30:00+02:00', '2023-08-15'.
    """
    if not value:
        return None

    if isinstance(value, (bytes, bytearray)):
        value = value.decode("utf-8", errors="ignore")

    value = str(value).strip()
    if not value:
        return None

    try:
        clean_iso = value.replace("Z", "+00:00")
        dt = datetime.fromisoformat(clean_iso)
        return dt.replace(tzinfo=None)
    except ValueError:
        pass

    for fmt in (
        "%Y-%m-%d %H:%M:%S",
        "%Y:%m:%d %H:%M:%S",
        "%Y-%m-%d",
        "%Y:%m:%d",
    ):
        try:
            return datetime.strptime(value[:19], fmt)
        except ValueError:
            pass

    return None


def extract_photo_date(
    exif: Any = None,
    iptc: dict[tuple[int, int], Any] | None = None,
    raw_xmp: str | None = None,
) -> datetime | None:
    """
    Extract photo capture date using industry standard (MWG) precedence:
    1. EXIF DateTimeOriginal (Tag 36867) from EXIF SubIFD / 0th IFD
    2. IPTC Date Created (Tag 2:55) & Time Created (Tag 2:60)
    3. EXIF DateTimeDigitized (Tag 36868) from EXIF SubIFD / 0th IFD
    4. XMP DateCreated / CreateDate / DateTimeOriginal

    TIFF DateTime (Tag 306) is intentionally excluded because it reflects
    file modification / export time rather than the photo capture time.
    """
    # 1. EXIF DateTimeOriginal (Hardware shutter timestamp)
    if exif is not None:
        exif_ifd = {}
        if hasattr(exif, "get_ifd"):
            try:
                exif_ifd = exif.get_ifd(IFD.Exif) or {}
            except Exception:
                exif_ifd = {}

        dt_original = exif_ifd.get(36867) if isinstance(exif_ifd, dict) else None
        if not dt_original and hasattr(exif, "get"):
            dt_original = exif.get(36867)

        parsed = _parse_exif_datetime(dt_original)
        if parsed:
            return parsed

    # 2. IPTC Date Created + Time Created (Intellectual creation date)
    if iptc is not None:
        iptc_date = iptc.get((2, 55))  # Date Created
        iptc_time = iptc.get((2, 60))  # Time Created
        parsed = _parse_iptc_datetime(iptc_date, iptc_time)
        if parsed:
            return parsed

    # 3. EXIF DateTimeDigitized (Digitization timestamp fallback)
    if exif is not None:
        exif_ifd = {}
        if hasattr(exif, "get_ifd"):
            try:
                exif_ifd = exif.get_ifd(IFD.Exif) or {}
            except Exception:
                exif_ifd = {}

        dt_digitized = exif_ifd.get(36868) if isinstance(exif_ifd, dict) else None
        if not dt_digitized and hasattr(exif, "get"):
            dt_digitized = exif.get(36868)

        parsed = _parse_exif_datetime(dt_digitized)
        if parsed:
            return parsed

    # 4. XMP Date Created / CreateDate
    if raw_xmp:
        xmp_date_str = _extract_first_xmp_value(
            raw_xmp,
            [
                r"<photoshop:DateCreated>(.*?)</photoshop:DateCreated>",
                r"<xmp:CreateDate>(.*?)</xmp:CreateDate>",
                r"<exif:DateTimeOriginal>(.*?)</exif:DateTimeOriginal>",
            ],
        )
        if xmp_date_str:
            parsed = _parse_xmp_datetime(xmp_date_str)
            if parsed:
                return parsed

    return None


def extract_image_metadata(image_path: Path | str) -> dict[str, Any]:
    """
    Extract image metadata needed for tagging, geocoding, watermarking,
    and hosted feature layer schema fields.

    Returns:
        Dictionary containing keywords, title, subject, description,
        latitude, longitude, photo date, copyright/creator fields,
        altitude, and original image dimensions.
    """
    image_path = Path(image_path)

    metadata: dict[str, Any] = {
        "keywords": [],
        "title": "",
        "subject": "",
        "description": "",
        "latitude": None,
        "longitude": None,
        "altitude": None,
        "photo_date": None,
        "copyright_notice": "",
        "copyright": "",
        "creator": "",
        "artist": "",
        "credit": "",
        "image_width": None,
        "image_height": None,
    }

    try:
        with Image.open(image_path) as img:
            metadata["image_width"], metadata["image_height"] = img.size

            # ----------------------------------------------------------
            # IPTC metadata
            # ----------------------------------------------------------
            iptc = getiptcinfo(img)

            if iptc:
                raw_keywords = iptc.get((2, 25))  # Keywords

                if raw_keywords:
                    if isinstance(raw_keywords, list):
                        metadata["keywords"] = [
                            decoded.lower()
                            for value in raw_keywords
                            if (decoded := _decode_metadata_value(value))
                        ]
                    else:
                        keyword = _decode_metadata_value(raw_keywords).lower()
                        metadata["keywords"] = [keyword] if keyword else []

                metadata["title"] = _decode_metadata_value(
                    iptc.get((2, 5))  # Object Name / Title
                )

                metadata["subject"] = _decode_metadata_value(
                    iptc.get((2, 105))  # Headline
                )

                metadata["description"] = _decode_metadata_value(
                    iptc.get((2, 120))  # Caption / Abstract
                )

                metadata["creator"] = _decode_metadata_value(
                    iptc.get((2, 80))  # By-line / creator
                )

                metadata["credit"] = _decode_metadata_value(
                    iptc.get((2, 110))  # Credit
                )

                metadata["copyright_notice"] = _decode_metadata_value(
                    iptc.get((2, 116))  # Copyright Notice
                )

            # ----------------------------------------------------------
            # EXIF metadata
            # ----------------------------------------------------------
            exif = img.getexif()

            if exif:
                # Some image-management software writes these fields into
                # Windows XP EXIF tags.
                xp_title = _decode_xp_field(exif.get(40091))    # XPTitle
                xp_subject = _decode_xp_field(exif.get(40095))  # XPSubject
                xp_author = _decode_xp_field(exif.get(40093))   # XPAuthor

                if xp_title and not metadata["title"]:
                    metadata["title"] = xp_title

                if xp_subject and not metadata["subject"]:
                    metadata["subject"] = xp_subject

                if xp_author and not metadata["creator"]:
                    metadata["creator"] = xp_author

                metadata["artist"] = (
                    metadata["artist"]
                    or _decode_metadata_value(exif.get(315))  # Artist
                )

                metadata["copyright"] = (
                    metadata["copyright"]
                    or _decode_metadata_value(exif.get(33432))  # Copyright
                )

                # ------------------------------------------------------
                # GPS metadata
                # ------------------------------------------------------
                gps_ifd = exif.get_ifd(IFD.GPSInfo)

                if gps_ifd:
                    gps_info = {
                        GPSTAGS.get(tag, tag): value
                        for tag, value in gps_ifd.items()
                    }

                    raw_latitude = gps_info.get("GPSLatitude")
                    raw_longitude = gps_info.get("GPSLongitude")

                    latitude_ref = gps_info.get("GPSLatitudeRef")
                    longitude_ref = gps_info.get("GPSLongitudeRef")

                    metadata["latitude"] = get_decimal_from_dms(
                        raw_latitude,
                        latitude_ref,
                        axis="latitude",
                    )

                    metadata["longitude"] = get_decimal_from_dms(
                        raw_longitude,
                        longitude_ref,
                        axis="longitude",
                    )

                    raw_altitude = gps_info.get("GPSAltitude")
                    altitude_ref = gps_info.get("GPSAltitudeRef")

                    if raw_altitude is not None:
                        try:
                            altitude = _gps_component_to_float(raw_altitude)

                            # GPSAltitudeRef 1 means below sea level.
                            if isinstance(altitude_ref, bytes):
                                altitude_ref_value = int.from_bytes(
                                    altitude_ref,
                                    byteorder="big",
                                )
                            elif altitude_ref is None:
                                altitude_ref_value = 0
                            else:
                                altitude_ref_value = int(altitude_ref)

                            if altitude_ref_value == 1:
                                altitude = -abs(altitude)

                            metadata["altitude"] = round(altitude, 2)

                        except (
                            TypeError,
                            ValueError,
                            ZeroDivisionError,
                            OverflowError,
                        ):
                            metadata["altitude"] = None

            # ----------------------------------------------------------
            # Lightweight XMP fallbacks
            # ----------------------------------------------------------
            raw_xmp = (
                img.info.get("XML:com.adobe.xmp")
                or img.info.get("xmp")
                or ""
            )

            if isinstance(raw_xmp, bytes):
                raw_xmp = raw_xmp.decode("utf-8", "ignore")

            if raw_xmp:
                if not metadata["copyright_notice"]:
                    metadata["copyright_notice"] = _extract_first_xmp_value(
                        raw_xmp,
                        [
                            r"<dc:rights[^>]*>(.*?)</dc:rights>",
                            r'photoshop:Copyright="([^"]+)"',
                            r'xmpRights:UsageTerms="([^"]+)"',
                        ],
                    )

                if not metadata["creator"]:
                    metadata["creator"] = _extract_first_xmp_value(
                        raw_xmp,
                        [
                            r"<dc:creator[^>]*>(.*?)</dc:creator>",
                            r'photoshop:AuthorsPosition="([^"]+)"',
                        ],
                    )

            # ----------------------------------------------------------
            # Resolve photo capture date
            # ----------------------------------------------------------
            metadata["photo_date"] = extract_photo_date(
                exif=exif,
                iptc=iptc,
                raw_xmp=raw_xmp,
            )

    except Exception as error:
        print(f"Error extracting metadata from {image_path}: {error}")

    metadata["watermark_text"] = get_watermark_text(metadata)

    return metadata
