#!/usr/bin/env python3
"""
NasaFTPOS statik veri ve astronomik örnek üreticisi.
Hiçbir harici kütüphane gerektirmez (yalnızca Python 3 standart kütüphanesi).
Ürettikleri:
  - public/favicon.svg
  - public/wallpaper.jpg (gerçek JPEG, uzay X-ışını gökyüzü arka planı)
  - public/data/samples/*.fits (gerçek FITS 4.0 çoklu bölüm, olay tablosu, GTI, ışık eğrisi, WCS görüntü)
  - public/data/images/*.png ve *.gif (MAXI, Fermi GBM patlamaları, Einstein HRI/IPC, ASCA)
  - public/data/text/* (HEASARC README, katalog dökümleri, parametre dosyaları)
  - public/data/web/*.html (HEASARC W3Browse katalog sayfaları)
  - public/data/archive-index.json (gerçekçi HEASARC arşiv dizin ağacı)
"""
import gzip
import json
import math
import os
import random
import struct
import zlib

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PUB = os.path.join(ROOT, "public")
DATA = os.path.join(PUB, "data")

for sub in ["", "samples", "images", "text", "web"]:
    os.makedirs(os.path.join(DATA, sub), exist_ok=True)

rng = random.Random(20261224)


# ---------------------------------------------------------------------------
# 1. Saf Python PNG, GIF89a ve Baseline JPEG yazıcıları
# ---------------------------------------------------------------------------

def write_png(path, w, h, rgb_bytes):
    """8-bit RGB PNG dosyası yazar."""
    raw = bytearray()
    stride = w * 3
    for y in range(h):
        raw.append(0)
        raw.extend(rgb_bytes[y * stride : (y + 1) * stride])

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def rgb_to_palette(rgb_bytes, w, h, max_colors=64):
    """3-3-2 / nicemleme ile 256 renklik palet ve indeks dizisi üretir."""
    pal = []
    idx_map = {}
    indices = bytearray(w * h)
    for i in range(w * h):
        r = rgb_bytes[i * 3] >> 4
        g = rgb_bytes[i * 3 + 1] >> 4
        b = rgb_bytes[i * 3 + 2] >> 4
        key = (r << 8) | (g << 4) | b
        ci = idx_map.get(key)
        if ci is None:
            if len(pal) < 256:
                ci = len(pal)
                pal.append((min(255, r * 17), min(255, g * 17), min(255, b * 17)))
                idx_map[key] = ci
            else:
                ci = (r + g + b) % 256
        indices[i] = ci
    while len(pal) < 256:
        pal.append((0, 0, 0))
    pal_bytes = bytearray()
    for r, g, b in pal[:256]:
        pal_bytes.extend((r, g, b))
    return bytes(pal_bytes), bytes(indices)


def lzw_encode_min(data, min_code_size=8):
    """GIF89a için güvenli clear+literal LZW kodlaması."""
    clear = 1 << min_code_size
    eoi = clear + 1
    code_size = min_code_size + 1
    out = bytearray()
    bitbuf = 0
    bitcnt = 0

    def emit(code):
        nonlocal bitbuf, bitcnt
        bitbuf |= code << bitcnt
        bitcnt += code_size
        while bitcnt >= 8:
            out.append(bitbuf & 0xFF)
            bitbuf >>= 8
            bitcnt -= 8

    emit(clear)
    count = 0
    for b in data:
        emit(b)
        count += 1
        if count >= 100:
            emit(clear)
            count = 0
    emit(eoi)
    if bitcnt > 0:
        out.append(bitbuf & 0xFF)
    return bytes(out)


def write_gif(path, w, h, rgb_bytes):
    """Geçerli GIF89a dosyası yazar."""
    pal_bytes, indices = rgb_to_palette(rgb_bytes, w, h)
    lzw = lzw_encode_min(indices, 8)
    blocks = bytearray()
    for i in range(0, len(lzw), 255):
        sub = lzw[i : i + 255]
        blocks.append(len(sub))
        blocks.extend(sub)
    blocks.append(0)
    out = bytearray()
    out.extend(b"GIF89a")
    out.extend(struct.pack("<HHBBB", w, h, 0xF7, 0, 0))
    out.extend(pal_bytes)
    out.extend(b"\x2c" + struct.pack("<HHHHB", 0, 0, w, h, 0))
    out.extend(b"\x08")
    out.extend(blocks)
    out.append(0x3B)
    with open(path, "wb") as f:
        f.write(out)


# --- Saf Python baseline DCT JPEG yazıcı ---
ZIGZAG = [
    0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5,
    12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
    35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51,
    58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]
QY = [
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
]
CHROMA_Q = [
    17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99,
    24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
    99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
]
STD_DC_LUM_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0]
STD_DC_LUM_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
STD_DC_CHR_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0]
STD_DC_CHR_VAL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
STD_AC_LUM_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125]
STD_AC_LUM_VAL = [
    0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
    0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xA1, 0x08, 0x23, 0x42, 0xB1, 0xC1, 0x15, 0x52, 0xD1, 0xF0,
    0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0A, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x25, 0x26, 0x27, 0x28,
    0x29, 0x2A, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
    0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
    0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
    0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6, 0xA7,
    0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3, 0xC4, 0xC5,
    0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA, 0xE1, 0xE2,
    0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF1, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8,
    0xF9, 0xFA,
]
STD_AC_CHR_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 119]
STD_AC_CHR_VAL = [
    0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
    0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xA1, 0xB1, 0xC1, 0x09, 0x23, 0x33, 0x52, 0xF0,
    0x15, 0x62, 0x72, 0xD1, 0x0A, 0x16, 0x24, 0x34, 0xE1, 0x25, 0xF1, 0x17, 0x18, 0x19, 0x1A, 0x26,
    0x27, 0x28, 0x29, 0x2A, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3A, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
    0x49, 0x4A, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5A, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
    0x69, 0x6A, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7A, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
    0x88, 0x89, 0x8A, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0xA2, 0xA3, 0xA4, 0xA5,
    0xA6, 0xA7, 0xA8, 0xA9, 0xAA, 0xB2, 0xB3, 0xB4, 0xB5, 0xB6, 0xB7, 0xB8, 0xB9, 0xBA, 0xC2, 0xC3,
    0xC4, 0xC5, 0xC6, 0xC7, 0xC8, 0xC9, 0xCA, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9, 0xDA,
    0xE2, 0xE3, 0xE4, 0xE5, 0xE6, 0xE7, 0xE8, 0xE9, 0xEA, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF8,
    0xF9, 0xFA,
]
COS_T = [[math.cos((2 * x + 1) * u * math.pi / 16.0) * (0.35355339 if u == 0 else 0.5) for x in range(8)] for u in range(8)]


def build_huff(bits, vals):
    code = 0
    tbl = {}
    k = 0
    for length in range(1, 17):
        for _ in range(bits[length - 1]):
            tbl[vals[k]] = (code, length)
            code += 1
            k += 1
        code <<= 1
    return tbl


def write_jpeg(path, w, h, rgb_bytes, quality=78):
    """Saf Python baseline YCbCr JPEG dosyası yazar."""
    qscale = max(1, min(100, quality))
    scale = 5000 // qscale if qscale < 50 else 200 - 2 * qscale
    qy = [max(1, min(255, (q * scale + 50) // 100)) for q in QY]
    qc = [max(1, min(255, (q * scale + 50) // 100)) for q in CHROMA_Q]

    def div_round(a, b):
        return int(math.floor((a + (b >> 1)) / b)) if a >= 0 else -int(math.floor((-a + (b >> 1)) / b))

    td_y = COS_T
    td_y_t = COS_T

    dc_lum = build_huff(STD_DC_LUM_BITS, STD_DC_LUM_VAL)
    ac_lum = build_huff(STD_AC_LUM_BITS, STD_AC_LUM_VAL)
    dc_chr = build_huff(STD_DC_CHR_BITS, STD_DC_CHR_VAL)
    ac_chr = build_huff(STD_AC_CHR_BITS, STD_AC_CHR_VAL)

    out = bytearray()
    out.extend(b"\xFF\xD8")
    out.extend(b"\xFF\xE0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")

    # DQT
    out.extend(b"\xFF\xDB" + struct.pack(">H", 67) + b"\x00" + bytes(qy[ZIGZAG[i]] for i in range(64)))
    out.extend(b"\xFF\xDB" + struct.pack(">H", 67) + b"\x01" + bytes(qc[ZIGZAG[i]] for i in range(64)))

    # SOF0 (4:4:4)
    out.extend(b"\xFF\xC0" + struct.pack(">HBHHB", 17, 8, h, w, 3))
    out.extend(bytes([1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]))

    # DHT
    def dht(cls, tid, bits, vals):
        b = bytearray([(cls << 4) | tid]) + bytearray(bits) + bytearray(vals)
        return b"\xFF\xC4" + struct.pack(">H", len(b) + 2) + bytes(b)

    out.extend(dht(0, 0, STD_DC_LUM_BITS, STD_DC_LUM_VAL))
    out.extend(dht(1, 0, STD_AC_LUM_BITS, STD_AC_LUM_VAL))
    out.extend(dht(0, 1, STD_DC_CHR_BITS, STD_DC_CHR_VAL))
    out.extend(dht(1, 1, STD_AC_CHR_BITS, STD_AC_CHR_VAL))

    # SOS
    out.extend(b"\xFF\xDA" + struct.pack(">HB", 12, 3) + bytes([1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0]))

    bitbuf = 0
    bitcnt = 0

    def put_bits(val, nbits):
        nonlocal bitbuf, bitcnt
        bitbuf = ((bitbuf << nbits) | (val & ((1 << nbits) - 1))) & 0xFFFFFFFF
        bitcnt += nbits
        while bitcnt >= 8:
            byte = (bitbuf >> (bitcnt - 8)) & 0xFF
            out.append(byte)
            if byte == 0xFF:
                out.append(0x00)
            bitcnt -= 8
            bitbuf &= (1 << bitcnt) - 1 if bitcnt else 0

    def category(v):
        if v == 0:
            return 0, 0
        a = abs(v)
        cat = a.bit_length()
        bits = v if v > 0 else ((1 << cat) - 1 + v)
        return cat, bits

    def encode_block(blk, q, prev_dc, dc_h, ac_h):
        # 2D DCT-II
        tmp = [0.0] * 64
        for y in range(8):
            for u in range(8):
                s = 0.0
                for x in range(8):
                    s += blk[y * 8 + x] * td_y[u][x]
                tmp[y * 8 + u] = s
        coef = [0] * 64
        for u in range(8):
            for v in range(8):
                s = 0.0
                for y in range(8):
                    s += tmp[y * 8 + u] * td_y_t[v][y]
                coef[v * 8 + u] = div_round(s, q[v * 8 + u])
        zz = [coef[ZIGZAG[i]] for i in range(64)]
        diff = zz[0] - prev_dc
        cat, bits = category(diff)
        c, l = dc_h[cat]
        put_bits(c, l)
        if cat:
            put_bits(bits, cat)
        run = 0
        for i in range(1, 64):
            v = zz[i]
            if v == 0:
                run += 1
            else:
                while run >= 16:
                    c, l = ac_h[0xF0]
                    put_bits(c, l)
                    run -= 16
                cat, bits = category(v)
                sym = (run << 4) | cat
                c, l = ac_h[sym]
                put_bits(c, l)
                put_bits(bits, cat)
                run = 0
        if run > 0:
            c, l = ac_h[0x00]
            put_bits(c, l)
        return zz[0]

    # Convert RGB -> Y, Cb, Cr planes
    yp = [0.0] * (w * h)
    cb = [0.0] * (w * h)
    cr = [0.0] * (w * h)
    for i in range(w * h):
        r, g, b = rgb_bytes[i * 3], rgb_bytes[i * 3 + 1], rgb_bytes[i * 3 + 2]
        yp[i] = 0.299 * r + 0.587 * g + 0.114 * b - 128.0
        cb[i] = -0.168736 * r - 0.331264 * g + 0.5 * b
        cr[i] = 0.5 * r - 0.418688 * g - 0.081312 * b

    bw = (w + 7) // 8
    bh = (h + 7) // 8
    py_dc = pcb_dc = pcr_dc = 0
    for by in range(bh):
        for bx in range(bw):
            by_blk = [0.0] * 64
            bcb_blk = [0.0] * 64
            bcr_blk = [0.0] * 64
            for y in range(8):
                yy = min(h - 1, by * 8 + y)
                for x in range(8):
                    xx = min(w - 1, bx * 8 + x)
                    idx = yy * w + xx
                    by_blk[y * 8 + x] = yp[idx]
                    bcb_blk[y * 8 + x] = cb[idx]
                    bcr_blk[y * 8 + x] = cr[idx]
            py_dc = encode_block(by_blk, qy, py_dc, dc_lum, ac_lum)
            pcb_dc = encode_block(bcb_blk, qc, pcb_dc, dc_chr, ac_chr)
            pcr_dc = encode_block(bcr_blk, qc, pcr_dc, dc_chr, ac_chr)

    if bitcnt > 0:
        put_bits((1 << (8 - bitcnt)) - 1, 8 - bitcnt)
    out.extend(b"\xFF\xD9")
    with open(path, "wb") as f:
        f.write(bytes(out))


# ---------------------------------------------------------------------------
# 2. Renk paletleri ve astronomik görüntü üreticileri
# ---------------------------------------------------------------------------

HEAT_STOPS = [(8, 0, 0), (107, 0, 0), (210, 26, 0), (255, 138, 0), (255, 224, 102), (255, 255, 255)]
VIRIDIS_STOPS = [(68, 1, 84), (59, 82, 139), (33, 145, 140), (94, 201, 98), (253, 231, 37)]


def sample_lut(stops, t):
    t = max(0.0, min(1.0, t))
    p = t * (len(stops) - 1)
    i = min(len(stops) - 2, int(p))
    f = p - i
    return (
        int(round(stops[i][0] + (stops[i + 1][0] - stops[i][0]) * f)),
        int(round(stops[i][1] + (stops[i + 1][1] - stops[i][1]) * f)),
        int(round(stops[i][2] + (stops[i + 1][2] - stops[i][2]) * f)),
    )


def render_xray_field(w, h, sources, rings=None, filaments=None, diffuse=0.04):
    """Gerçekçi Poisson gürültülü X-ışını teleskop alanı üretir."""
    vals = [0.0] * (w * h)
    for y in range(h):
        ny = (y - h / 2) / (min(w, h) / 2)
        for x in range(w):
            nx = (x - w / 2) / (min(w, h) / 2)
            v = diffuse + rng.expovariate(1.0 / max(0.005, diffuse))
            for sx, sy, amp, sig, ell in sources:
                dx = (x - sx * w) / (sig * min(w, h))
                dy = (y - sy * h) / (sig * min(w, h) * ell)
                r2 = dx * dx + dy * dy
                if r2 < 25.0:
                    v += amp * math.exp(-0.5 * r2) + (rng.expovariate(1.0) * amp * 0.08 if r2 < 9 else 0)
            if rings:
                for rx, ry, rad, width, amp in rings:
                    dx = (x - rx * w) / w
                    dy = (y - ry * h) / h
                    r = math.hypot(dx, dy)
                    ang = math.atan2(dy, dx)
                    mod = 1.0 + 0.28 * math.sin(5 * ang) + 0.16 * math.cos(9 * ang + 0.7) + 0.1 * math.sin(13 * ang)
                    d = (r - rad * mod) / width
                    v += amp * math.exp(-0.5 * d * d)
            if filaments:
                for fx, fy, ang, length, width, amp in filaments:
                    dx = (x - fx * w) / w
                    dy = (y - fy * h) / h
                    u = dx * math.cos(ang) + dy * math.sin(ang)
                    vv = -dx * math.sin(ang) + dy * math.cos(ang)
                    if abs(u) < length * 2.5:
                        v += amp * math.exp(-0.5 * (u / length) ** 2 - 0.5 * (vv / width) ** 2)
            vals[y * w + x] = max(0.0, v)
    return vals


def vals_to_rgb(vals, w, h, stops=HEAT_STOPS, gamma=0.55):
    finite = sorted(vals)
    lo = finite[int(len(finite) * 0.02)]
    hi = finite[int(len(finite) * 0.997)] or 1.0
    span = max(1e-6, hi - lo)
    out = bytearray(w * h * 3)
    for i, v in enumerate(vals):
        t = max(0.0, min(1.0, (v - lo) / span)) ** gamma
        r, g, b = sample_lut(stops, t)
        out[i * 3] = r
        out[i * 3 + 1] = g
        out[i * 3 + 2] = b
    return bytes(out)


def render_maxi_skymap(w, h, seed_offset=0):
    """MAXI tüm gökyüzü X-ışını haritası (galaktik düzlem + parlak kaynaklar)."""
    r = random.Random(55060 + seed_offset * 137)
    vals = [0.0] * (w * h)
    # Gerçek X-ışını gökyüzünün parlak kaynakları (galaktik dağılımlı)
    bright = [
        (0.48, 0.54, 1.0, 0.035),   # Sco X-1
        (0.58, 0.43, 0.85, 0.030),  # Cyg X-1
        (0.43, 0.39, 0.78, 0.032),  # Crab (M1)
        (0.62, 0.50, 0.72, 0.028),  # GX 5-1 / Galactic Center
        (0.28, 0.46, 0.55, 0.030),  # Vela
        (0.52, 0.34, 0.62, 0.028),  # Cas A / Cyg Loop
        (0.74, 0.58, 0.45, 0.032),  # Cen A
        (0.18, 0.56, 0.40, 0.030),  # Perseus / 3C273
    ]
    for _ in range(18):
        bright.append((r.uniform(0.08, 0.92), r.uniform(0.24, 0.76), r.uniform(0.12, 0.35), r.uniform(0.015, 0.03)))
    for y in range(h):
        ny = (y / h - 0.5) * 2.0
        for x in range(w):
            nx = (x / w - 0.5) * 2.0
            # Elips / Mollweide benzeri gökyüzü maskesi
            if nx * nx + ny * ny * 1.35 > 0.96:
                vals[y * w + x] = 0.0
                continue
            # Galaktik düzlem bandı
            band = 0.28 * math.exp(-((ny + 0.04 * math.sin(nx * 4)) ** 2) / 0.025) * (1.0 - 0.4 * nx * nx)
            # Yumuşak X-ışını arka planı
            bg = 0.08 + 0.03 * math.cos(nx * 3.1) * math.sin(ny * 2.7) + r.expovariate(1.0 / 0.04)
            v = bg + band
            for sx, sy, amp, sig in bright:
                dx = (x / w - sx) / sig
                dy = (y / h - sy) / (sig * 1.4)
                d2 = dx * dx + dy * dy
                if d2 < 22:
                    v += amp * (1.0 + 0.2 * math.sin(seed_offset + sx * 9)) * math.exp(-0.5 * d2)
            vals[y * w + x] = v
    return vals_to_rgb(vals, w, h, HEAT_STOPS, gamma=0.62)


def render_fermi_lc(w, h, seed_n):
    """Fermi GBM 12 dedektörlü gama ışını patlaması ışık eğrisi grafiği üretir."""
    r = random.Random(seed_n)
    rgb = bytearray([255] * (w * h * 3))  # beyaz arka plan (NASA quicklook stili)

    def px(x, y, c):
        if 0 <= x < w and 0 <= y < h:
            o = (y * w + x) * 3
            rgb[o], rgb[o + 1], rgb[o + 2] = c

    def rect(x0, y0, x1, y1, c):
        for y in range(max(0, y0), min(h, y1)):
            for x in range(max(0, x0), min(w, x1)):
                px(x, y, c)

    def line(x0, y0, x1, y1, c):
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            px(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    # Üst başlık şeridi
    rect(0, 0, w, 22, (236, 241, 240))
    rect(0, 21, w, 22, (170, 183, 181))
    # 3 sütun × 4 satır = 12 dedektör paneli (NaI 0..9 + BGO 0..1)
    cols, rows = 3, 4
    pad_x, pad_y = 12, 28
    pw = (w - pad_x * (cols + 1)) // cols
    ph = (h - pad_y - 12 * rows) // rows
    t_peak = r.uniform(0.35, 0.55)
    width_b = r.uniform(0.05, 0.14)
    mult = r.uniform(0.7, 1.25)
    for row in range(rows):
        for col in range(cols):
            idx = row * cols + col
            x0 = pad_x + col * (pw + pad_x)
            y0 = pad_y + row * (ph + 8)
            x1 = x0 + pw
            y1 = y0 + ph
            rect(x0, y0, x1, y1, (250, 252, 251))
            # Eksenler
            line(x0, y1, x1, y1, (70, 89, 87))
            line(x0, y0, x0, y1, (70, 89, 87))
            # Izgaralar
            for gx in range(1, 4):
                xx = x0 + (pw * gx) // 4
                for yy in range(y0 + 2, y1, 4):
                    px(xx, yy, (220, 228, 226))
            # Işık eğrisi
            is_bgo = idx >= 10
            sig_det = (1.4 if is_bgo else 0.7) * r.uniform(0.4, 1.2)
            col_line = (185, 52, 19) if not is_bgo else (23, 80, 84)
            pts = []
            npts = pw - 4
            for i in range(npts):
                t = i / npts
                # FRED / çift tepeli GRB profili
                g1 = sig_det * math.exp(-0.5 * ((t - t_peak) / (width_b * 0.55)) ** 2)
                g2 = sig_det * 0.55 * math.exp(-0.5 * ((t - (t_peak + width_b * 1.1)) / (width_b * 0.9)) ** 2)
                tail = sig_det * 0.25 * math.exp(-max(0, t - t_peak) / (width_b * 2.2)) if t >= t_peak else 0.0
                val = (g1 + g2 + tail) * mult + r.gauss(0, 0.14)
                yy = int(y1 - 4 - max(0.0, min(1.0, (val + 0.35) / 3.2)) * (ph - 8))
                pts.append((x0 + 2 + i, max(y0 + 2, min(y1 - 2, yy))))
            for i in range(1, len(pts)):
                line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], col_line)
    return bytes(rgb)


def render_wallpaper(w, h):
    """Koyu uzay X-ışını gökyüzü arka plan resmi (NasaFTPOS teması)."""
    rgb = bytearray(w * h * 3)
    r = random.Random(19780101)
    # Kozmik toz + galaktik düzlem X-ışını parıltısı + derin petrol/kor tonları
    pts = [(r.uniform(0, w), r.uniform(0, h), r.uniform(0.4, 1.8), r.choice([(255, 154, 60), (185, 62, 26), (64, 175, 182), (230, 210, 185)])) for _ in range(180)]
    for y in range(h):
        ny = (y - h * 0.5) / (h * 0.5)
        for x in range(w):
            nx = (x - w * 0.5) / (w * 0.5)
            # Koyu köşe vinyeti (#0a0203)
            vig = max(0.25, 1.0 - 0.55 * (nx * nx + ny * ny))
            # Çapraz galaktik kuşak
            diag = ny * 0.85 - nx * 0.35
            band = math.exp(-(diag * diag) / 0.075)
            w1 = math.sin(nx * 3.2 + 0.4) * math.cos(ny * 2.8 - 0.3)
            w2 = math.cos(nx * 6.5 - ny * 4.1) * 0.5
            neb = max(0.0, (w1 + w2 + 0.6) * 0.5) * band
            petrol = max(0.0, 0.5 + 0.5 * math.sin(nx * 2.1 - ny * 1.9)) * band * 0.65
            ember = max(0.0, 0.5 + 0.5 * math.cos(nx * 3.7 + ny * 2.2)) * neb * 0.7
            rr = int(min(255, (14 + 46 * ember + 18 * band) * vig))
            gg = int(min(255, (4 + 24 * petrol + 12 * neb) * vig))
            bb = int(min(255, (7 + 28 * petrol + 6 * neb) * vig))
            o = (y * w + x) * 3
            rgb[o], rgb[o + 1], rgb[o + 2] = rr, gg, bb
    # X-ışını nokta kaynakları ve ince ızgara
    for sx, sy, rad, col in pts:
        ix, iy = int(sx), int(sy)
        ir = max(1, int(rad * 1.6))
        for dy in range(-ir, ir + 1):
            for dx in range(-ir, ir + 1):
                xx, yy = ix + dx, iy + dy
                if 0 <= xx < w and 0 <= yy < h:
                    f = math.exp(-(dx * dx + dy * dy) / (0.9 * rad * rad))
                    o = (yy * w + xx) * 3
                    rgb[o] = min(255, int(rgb[o] + col[0] * f * 0.75))
                    rgb[o + 1] = min(255, int(rgb[o + 1] + col[1] * f * 0.75))
                    rgb[o + 2] = min(255, int(rgb[o + 2] + col[2] * f * 0.75))
    # Çok hafif astronomik koordinat ağı
    for x in range(0, w, w // 12):
        for y in range(0, h, 2):
            o = (y * w + x) * 3
            rgb[o] = min(255, rgb[o] + 12)
            rgb[o + 1] = min(255, rgb[o + 1] + 22)
            rgb[o + 2] = min(255, rgb[o + 2] + 22)
    for y in range(0, h, h // 8):
        for x in range(0, w, 2):
            o = (y * w + x) * 3
            rgb[o] = min(255, rgb[o] + 12)
            rgb[o + 1] = min(255, rgb[o + 1] + 22)
            rgb[o + 2] = min(255, rgb[o + 2] + 22)
    return bytes(rgb)


# ---------------------------------------------------------------------------
# 3. Gerçek FITS 4.0 yazıcısı
# ---------------------------------------------------------------------------

def fits_card(key, val=None, comment=""):
    key = key[:8].ljust(8)
    if val is None:
        card = f"{key}{comment}"
    elif isinstance(val, bool):
        v = "T" if val else "F"
        card = f"{key}= {v:>20}" + (f" / {comment}" if comment else "")
    elif isinstance(val, int):
        card = f"{key}= {val:>20d}" + (f" / {comment}" if comment else "")
    elif isinstance(val, float):
        s = f"{val:.10G}".replace("E", "E")
        card = f"{key}= {s:>20}" + (f" / {comment}" if comment else "")
    else:
        esc = str(val).replace("'", "''")
        if len(esc) < 8:
            esc = esc.ljust(8)
        card = f"{key}= '{esc}'"
        if comment:
            card += f" / {comment}"
    return card[:80].ljust(80).encode("ascii")


def fits_header_block(cards):
    raw = b"".join(cards) + b"END".ljust(80)
    rem = len(raw) % 2880
    if rem:
        raw += b" " * (2880 - rem)
    return raw


def pad_fits_data(data):
    rem = len(data) % 2880
    if rem:
        data += b"\x00" * (2880 - rem)
    return data


def build_image_hdu(w, h, vals, extra_cards):
    cards = [
        fits_card("SIMPLE", True, "Standard FITS format"),
        fits_card("BITPIX", -32, "IEEE single precision floating point"),
        fits_card("NAXIS", 2, "Number of data axes"),
        fits_card("NAXIS1", w, "Length of data axis 1"),
        fits_card("NAXIS2", h, "Length of data axis 2"),
        fits_card("EXTEND", True, "FITS dataset may contain extensions"),
    ]
    cards.extend(extra_cards)
    cards.append(fits_card("END"))
    hdr = fits_header_block(cards)
    buf = bytearray()
    for v in vals:
        buf.extend(struct.pack(">f", float(v)))
    return hdr + pad_fits_data(bytes(buf))


def build_empty_primary(extra_cards):
    cards = [
        fits_card("SIMPLE", True, "Standard FITS format"),
        fits_card("BITPIX", 8, "Character data"),
        fits_card("NAXIS", 0, "No image, extensions follow"),
        fits_card("EXTEND", True, "FITS dataset may contain extensions"),
    ]
    cards.extend(extra_cards)
    cards.append(fits_card("END"))
    return fits_header_block(cards)


def build_bintable_hdu(extname, col_defs, rows, extra_cards=()):
    """
    col_defs: list of (name, tform, tunit, fmt_char)
      fmt_char in 'I' (int16), 'J' (int32), 'E' (float32), 'D' (float64), 'A' (ascii str)
    """
    cards = [
        fits_card("XTENSION", "BINTABLE", "Binary table extension"),
        fits_card("BITPIX", 8, "8-bit bytes"),
        fits_card("NAXIS", 2, "2-dimensional binary table"),
    ]
    # calculate row width
    row_size = 0
    for name, tform, tunit, kind in col_defs:
        if kind == "I":
            row_size += 2
        elif kind == "J":
            row_size += 4
        elif kind == "E":
            row_size += 4
        elif kind == "D":
            row_size += 8
        elif kind.startswith("A"):
            row_size += int(kind[1:])
    cards.append(fits_card("NAXIS1", row_size, "Width of table in bytes"))
    cards.append(fits_card("NAXIS2", len(rows), "Number of rows in table"))
    cards.append(fits_card("PCOUNT", 0, "Size of special data area"))
    cards.append(fits_card("GCOUNT", 1, "One data group"))
    cards.append(fits_card("TFIELDS", len(col_defs), "Number of fields in each row"))
    for idx, (name, tform, tunit, kind) in enumerate(col_defs, 1):
        cards.append(fits_card(f"TTYPE{idx}", name, f"Label for field {idx}"))
        cards.append(fits_card(f"TFORM{idx}", tform, f"Data format of field {idx}"))
        if tunit:
            cards.append(fits_card(f"TUNIT{idx}", tunit, f"Physical unit of field {idx}"))
    cards.append(fits_card("EXTNAME", extname, "Name of this binary table extension"))
    cards.extend(extra_cards)
    cards.append(fits_card("END"))
    hdr = fits_header_block(cards)
    buf = bytearray()
    for row in rows:
        for (name, tform, tunit, kind), val in zip(col_defs, row):
            if kind == "I":
                buf.extend(struct.pack(">h", int(val)))
            elif kind == "J":
                buf.extend(struct.pack(">i", int(val)))
            elif kind == "E":
                buf.extend(struct.pack(">f", float(val)))
            elif kind == "D":
                buf.extend(struct.pack(">d", float(val)))
            elif kind.startswith("A"):
                n = int(kind[1:])
                s = str(val).encode("ascii", "replace")[:n]
                buf.extend(s.ljust(n, b" "))
    return hdr + pad_fits_data(bytes(buf))


# ---------------------------------------------------------------------------
# 4. Dosyaları üret
# ---------------------------------------------------------------------------

print("1/6 Favicon ve duvar kağıdı üretiliyor...")
favicon_svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#0c1313"/>
  <circle cx="32" cy="32" r="18" fill="none" stroke="#175054" stroke-width="3"/>
  <ellipse cx="32" cy="32" rx="26" ry="10" transform="rotate(-28 32 32)" fill="none" stroke="#ff9a3c" stroke-width="3"/>
  <circle cx="32" cy="32" r="7" fill="#b93413"/>
  <circle cx="50" cy="19" r="4" fill="#ff9a3c"/>
</svg>
"""
with open(os.path.join(PUB, "favicon.svg"), "w", encoding="utf-8") as f:
    f.write(favicon_svg)

wp_w, wp_h = 480, 300
write_jpeg(os.path.join(PUB, "wallpaper.jpg"), wp_w, wp_h, render_wallpaper(wp_w, wp_h), quality=80)

print("2/6 Gerçek FITS 4.0 örnek dosyaları üretiliyor...")
# sample.table.fits (HEASARC Hera örnek olay tablosu + GTI + LIGHTCURVE)
ev_cols = [
    ("TIME", "1D", "s", "D"),
    ("X", "1I", "pixel", "I"),
    ("Y", "1I", "pixel", "I"),
    ("PHA", "1I", "chan", "I"),
    ("PI", "1J", "chan", "J"),
    ("ENERGY", "1E", "keV", "E"),
    ("GRADE", "1I", "", "I"),
]
ev_rows = []
t = 1000.0
for i in range(1200):
    t += rng.expovariate(2.5)
    # İki parlak X-ışını kaynağı + dağınık arka plan
    if rng.random() < 0.72:
        cx, cy, sp = 4120 + (180 if rng.random() < 0.6 else -340), 4080 + (-140 if rng.random() < 0.6 else 290), 165
    else:
        cx, cy, sp = 4096, 4096, 1200
    x = max(3600, min(4600, int(rng.gauss(cx, sp))))
    y = max(3600, min(4600, int(rng.gauss(cy, sp))))
    pi = int(min(1023, max(25, rng.gammavariate(2.2, 115))))
    pha = int(pi * 1.15 + 12)
    energy = round(pi * 0.0146, 4)
    grade = rng.choice([0, 0, 0, 2, 3, 4, 6])
    ev_rows.append((t, x, y, pha, pi, energy, grade))

gti_cols = [("START", "1D", "s", "D"), ("STOP", "1D", "s", "D")]
gti_rows = [
    (1000.0, 1450.0),
    (1465.0, 1980.0),
    (2005.0, 2490.0),
    (2515.0, 2980.0),
    (3010.0, 3450.0),
]
lc_cols = [("TIME", "1D", "s", "D"), ("RATE", "1E", "counts/s", "E"), ("ERROR", "1E", "counts/s", "E"), ("COUNTS", "1J", "count", "J")]
lc_rows = []
for i in range(120):
    lt = 1000.0 + i * 20.0
    rate = max(0.2, 4.8 + 2.1 * math.sin(i * 0.18) + 0.9 * math.cos(i * 0.47) + rng.gauss(0, 0.55))
    cnt = int(round(rate * 20))
    err = math.sqrt(max(1, cnt)) / 20.0
    lc_rows.append((lt, round(rate, 4), round(err, 4), cnt))

primary_meta = [
    fits_card("TELESCOP", "HEASARC", "Simulated sample telescope"),
    fits_card("INSTRUME", "ACIS", "Imaging spectrometer"),
    fits_card("OBJECT", "HERA SAMPLE FIELD", "Sample X-ray target"),
    fits_card("DATE-OBS", "2025-11-14T08:12:00", "Observation start UTC"),
    fits_card("MJD-OBS", 60993.341667, "MJD of observation start"),
    fits_card("EXPOSURE", 2245.0, "Exposure time in seconds"),
    fits_card("ORIGIN", "NASA/HEASARC", "High Energy Astrophysics Archive"),
]
sample_table_bytes = (
    build_empty_primary(primary_meta)
    + build_bintable_hdu("EVENTS", ev_cols, ev_rows, [fits_card("HDUCLASS", "OGIP"), fits_card("HDUCLAS1", "EVENTS")])
    + build_bintable_hdu("GTI", gti_cols, gti_rows, [fits_card("HDUCLASS", "OGIP"), fits_card("HDUCLAS1", "GTI")])
    + build_bintable_hdu("LIGHTCURVE", lc_cols, lc_rows, [fits_card("TIMEDEL", 20.0, "Bin width in seconds")])
)
with open(os.path.join(DATA, "samples", "sample.table.fits"), "wb") as f:
    f.write(sample_table_bytes)

# sample.image.fits (160x160 Cas A süpernova kalıntısı, WCS TAN)
cas_sources = [(0.5, 0.5, 0.55, 0.045, 1.0), (0.44, 0.47, 0.35, 0.03, 1.1)]
cas_rings = [(0.5, 0.5, 0.26, 0.055, 0.95), (0.5, 0.5, 0.21, 0.04, 0.45)]
cas_fil = [
    (0.36, 0.45, 0.8, 0.14, 0.025, 0.6),
    (0.64, 0.55, -0.6, 0.13, 0.025, 0.55),
    (0.50, 0.72, 0.1, 0.12, 0.022, 0.5),
    (0.53, 0.28, -0.2, 0.11, 0.02, 0.48),
]
cas_vals = render_xray_field(160, 160, cas_sources, cas_rings, cas_fil, diffuse=0.06)
sample_img_cards = [
    fits_card("TELESCOP", "CHANDRA", "X-ray Observatory"),
    fits_card("INSTRUME", "ACIS-I", "Advanced CCD Imaging Spectrometer"),
    fits_card("OBJECT", "CASSIOPEIA A", "Supernova remnant"),
    fits_card("DATE-OBS", "2025-10-04T14:22:10", "Observation UTC"),
    fits_card("EXPOSURE", 48500.0, "Exposure time (s)"),
    fits_card("BUNIT", "counts/s", "Physical unit of array values"),
    fits_card("CTYPE1", "RA---TAN", "Right ascension, gnomonic projection"),
    fits_card("CTYPE2", "DEC--TAN", "Declination, gnomonic projection"),
    fits_card("CRPIX1", 80.0, "Reference pixel X"),
    fits_card("CRPIX2", 80.0, "Reference pixel Y"),
    fits_card("CRVAL1", 350.8500, "RA at reference pixel (deg)"),
    fits_card("CRVAL2", 58.8150, "Dec at reference pixel (deg)"),
    fits_card("CD1_1", -0.00013667, "WCS transformation matrix"),
    fits_card("CD1_2", 0.0),
    fits_card("CD2_1", 0.0),
    fits_card("CD2_2", 0.00013667),
    fits_card("ORIGIN", "NASA/HEASARC", "High Energy Astrophysics Archive"),
]
with open(os.path.join(DATA, "samples", "sample.image.fits"), "wb") as f:
    f.write(build_image_hdu(160, 160, cas_vals, sample_img_cards))

# chandra_events.fits (Yengeç Bulutsusu M1 olay listesi + ışık eğrisi + GTI)
m1_ev_rows = []
t = 2500.0
for i in range(1600):
    t += rng.expovariate(3.0)
    ang = rng.uniform(0, 2 * math.pi)
    rad = abs(rng.gauss(0, 340)) if rng.random() < 0.8 else rng.gauss(0, 800)
    x = max(200, min(1800, int(620 + rad * math.cos(ang))))
    y = max(200, min(1800, int(580 + rad * math.sin(ang))))
    pi = int(min(1200, max(40, rng.gammavariate(2.6, 140))))
    m1_ev_rows.append((t, x, y, pi + 15, pi, round(pi * 0.012, 4), rng.choice([0, 0, 0, 2, 4])))
m1_lc_rows = []
for i in range(150):
    lt = 2500.0 + i * 15.0
    rate = max(1.0, 18.5 + 4.2 * math.sin(i * 0.25) + 1.8 * math.sin(i * 0.9) + rng.gauss(0, 1.4))
    cnt = int(round(rate * 15))
    m1_lc_rows.append((lt, round(rate, 4), round(math.sqrt(max(1, cnt)) / 15.0, 4), cnt))
with open(os.path.join(DATA, "samples", "chandra_events.fits"), "wb") as f:
    f.write(
        build_empty_primary([
            fits_card("TELESCOP", "CHANDRA", "Chandra X-ray Observatory"),
            fits_card("INSTRUME", "ACIS-S", "ACIS Spectroscopy CCD"),
            fits_card("OBJECT", "CRAB NEBULA (M1)", "Pulsar wind nebula"),
            fits_card("DATE-OBS", "2026-01-18T03:40:00", "Observation UTC"),
            fits_card("EXPOSURE", 2250.0, "Exposure time (s)"),
            fits_card("RA_OBJ", 83.6331, "Target RA (deg)"),
            fits_card("DEC_OBJ", 22.0145, "Target Dec (deg)"),
        ])
        + build_bintable_hdu("EVENTS", ev_cols, m1_ev_rows, [fits_card("TLMIN2", 200), fits_card("TLMAX2", 1800), fits_card("TLMIN3", 200), fits_card("TLMAX3", 1800)])
        + build_bintable_hdu("LIGHTCURVE", lc_cols, m1_lc_rows, [fits_card("TIMEDEL", 15.0)])
        + build_bintable_hdu("GTI", gti_cols, [(2500.0, 3100.0), (3120.0, 4050.0), (4080.0, 4750.0)])
    )

# crab_xray.fits (M1 Yengeç Atarcası görüntüsü + WCS)
crab_fil = [
    (0.5, 0.5, 0.15, 0.25, 0.04, 1.1),
    (0.5, 0.5, 1.72, 0.25, 0.04, 1.05),
    (0.5, 0.5, 0.0, 0.22, 0.08, 0.9),
]
crab_vals = render_xray_field(160, 160, [(0.5, 0.5, 2.2, 0.022, 1.0), (0.42, 0.46, 0.6, 0.04, 1.2), (0.58, 0.54, 0.65, 0.04, 1.2)], [(0.5, 0.5, 0.22, 0.07, 0.6)], crab_fil, diffuse=0.08)
with open(os.path.join(DATA, "samples", "crab_xray.fits"), "wb") as f:
    f.write(
        build_image_hdu(160, 160, crab_vals, [
            fits_card("TELESCOP", "CHANDRA"),
            fits_card("INSTRUME", "HRC-I"),
            fits_card("OBJECT", "CRAB NEBULA"),
            fits_card("BUNIT", "counts"),
            fits_card("CTYPE1", "RA---TAN"),
            fits_card("CTYPE2", "DEC--TAN"),
            fits_card("CRPIX1", 80.0),
            fits_card("CRPIX2", 80.0),
            fits_card("CRVAL1", 83.6331),
            fits_card("CRVAL2", 22.0145),
            fits_card("CD1_1", -0.00004167),
            fits_card("CD1_2", 0.0),
            fits_card("CD2_1", 0.0),
            fits_card("CD2_2", 0.00004167),
        ])
    )

# wisconsin_soft_xray.fits (Tüm gökyüzü yumuşak X-ışını FITS haritası)
wisc_vals = render_xray_field(160, 160, [(0.32, 0.52, 1.4, 0.04, 1.0), (0.68, 0.44, 1.1, 0.035, 1.0), (0.5, 0.5, 0.9, 0.07, 1.8)], [(0.5, 0.5, 0.28, 0.14, 0.45)], [(0.5, 0.5, 0.15, 0.42, 0.06, 0.55)], diffuse=0.09)
with open(os.path.join(DATA, "samples", "wisconsin_soft_xray.fits"), "wb") as f:
    f.write(
        build_image_hdu(160, 160, wisc_vals, [
            fits_card("TELESCOP", "WISCONSIN", "Sky-sounding rocket"),
            fits_card("OBJECT", "SOFT X-RAY SKY (B BAND)"),
            fits_card("BUNIT", "10^-3 cts/s"),
            fits_card("CTYPE1", "RA---TAN"),
            fits_card("CTYPE2", "DEC--TAN"),
            fits_card("CRPIX1", 80.0),
            fits_card("CRPIX2", 80.0),
            fits_card("CRVAL1", 180.0),
            fits_card("CRVAL2", 0.0),
            fits_card("CD1_1", -0.25),
            fits_card("CD1_2", 0.0),
            fits_card("CD2_1", 0.0),
            fits_card("CD2_2", 0.25),
        ])
    )

# rosat_hri_cyg.fits
cyg_vals = render_xray_field(160, 160, [(0.36, 0.62, 1.2, 0.025, 1.0), (0.63, 0.37, 0.95, 0.028, 1.0)], [(0.5, 0.5, 0.3, 0.07, 0.7)], [(0.38, 0.4, -0.8, 0.16, 0.03, 0.6), (0.62, 0.6, 0.6, 0.15, 0.03, 0.55)], diffuse=0.05)
with open(os.path.join(DATA, "samples", "rosat_hri_cyg.fits"), "wb") as f:
    f.write(
        build_image_hdu(160, 160, cyg_vals, [
            fits_card("TELESCOP", "ROSAT"),
            fits_card("INSTRUME", "HRI"),
            fits_card("OBJECT", "CYGNUS LOOP"),
            fits_card("BUNIT", "counts/pixel"),
            fits_card("CTYPE1", "RA---TAN"),
            fits_card("CTYPE2", "DEC--TAN"),
            fits_card("CRPIX1", 80.0),
            fits_card("CRPIX2", 80.0),
            fits_card("CRVAL1", 312.75),
            fits_card("CRVAL2", 30.67),
            fits_card("CD1_1", -0.000222),
            fits_card("CD1_2", 0.0),
            fits_card("CD2_1", 0.0),
            fits_card("CD2_2", 0.000222),
        ])
    )

# m31_xray.fits
m31_srcs = [(0.5, 0.5, 1.6, 0.03, 1.0)] + [(rng.uniform(0.2, 0.8), rng.uniform(0.25, 0.75), rng.uniform(0.4, 1.1), rng.uniform(0.012, 0.022), 1.0) for _ in range(12)]
m31_vals = render_xray_field(160, 160, m31_srcs, [], [(0.5, 0.5, -0.45, 0.32, 0.08, 0.55)], diffuse=0.05)
with open(os.path.join(DATA, "samples", "m31_xray.fits"), "wb") as f:
    f.write(
        build_image_hdu(160, 160, m31_vals, [
            fits_card("TELESCOP", "XMM"),
            fits_card("INSTRUME", "EPIC-PN"),
            fits_card("OBJECT", "M31 ANDROMEDA"),
            fits_card("BUNIT", "counts"),
            fits_card("CTYPE1", "RA---TAN"),
            fits_card("CTYPE2", "DEC--TAN"),
            fits_card("CRPIX1", 80.0),
            fits_card("CRPIX2", 80.0),
            fits_card("CRVAL1", 10.6847),
            fits_card("CRVAL2", 41.2687),
            fits_card("CD1_1", -0.0001),
            fits_card("CD1_2", 0.0),
            fits_card("CD2_1", 0.0),
            fits_card("CD2_2", 0.0001),
        ])
    )

print("3/6 Astronomik görseller (MAXI, Fermi GBM, Einstein HRI/IPC, ASCA) üretiliyor...")
# MAXI gökyüzü haritaları
write_png(os.path.join(DATA, "images", "mx_mjd55060_55800_ssc_a_lrg.png"), 400, 220, render_maxi_skymap(400, 220, 0))
for idx, (fn, _) in enumerate([
    ("mx_mjd55060_55800_ssc_a", "2010-2012"),
    ("mx_mjd55800_56520_ssc_a", "2012-2014"),
    ("mx_mjd56520_57240_ssc_a", "2014-2016"),
    ("mx_mjd57240_57960_ssc_a", "2016-2018"),
    ("mx_mjd57960_58680_ssc_a", "2018-2020"),
    ("mx_mjd58680_59400_ssc_a", "2020-2022"),
]):
    rgb_s = render_maxi_skymap(200, 110, idx)
    write_png(os.path.join(DATA, "images", fn + ".png"), 200, 110, rgb_s)
    write_png(os.path.join(DATA, "images", fn + "_lrg.png"), 360, 198, render_maxi_skymap(360, 198, idx))

# Fermi GBM patlamaları (2026 ve 2025 son tetikleri)
BURSTS_2026 = [
    "bn261220945",
    "bn261218312",
    "bn261212807",
    "bn261205419",
    "bn261124633",
    "bn261116058",
]
BURSTS_2025 = [
    "bn251228410",
    "bn251219882",
    "bn251204317",
    "bn251118540",
]
for i, b in enumerate(BURSTS_2026):
    write_gif(os.path.join(DATA, "images", f"{b}.gif"), 360, 240, render_fermi_lc(360, 240, 1000 + i * 41))
for i, b in enumerate(BURSTS_2025):
    write_gif(os.path.join(DATA, "images", f"{b}.gif"), 360, 240, render_fermi_lc(360, 240, 2000 + i * 53))

# Einstein HRI
HRI_NAMES = ["hri_m1_1021.gif", "hri_cyg_1094.gif", "hri_cas_1204.gif", "hri_vela_1412.gif", "hri_3c273_1655.gif", "hri_m87_1891.gif"]
for i, fn in enumerate(HRI_NAMES):
    s = [(rng.uniform(0.3, 0.7), rng.uniform(0.3, 0.7), rng.uniform(0.8, 1.8), rng.uniform(0.02, 0.06), rng.uniform(0.8, 1.3)) for _ in range(4)]
    rings = [(0.5, 0.5, 0.24, 0.05, 0.8)] if i in (0, 2) else None
    vals = render_xray_field(180, 150, s, rings, None, diffuse=0.05)
    write_gif(os.path.join(DATA, "images", fn), 180, 150, vals_to_rgb(vals, 180, 150, HEAT_STOPS, 0.55))

# Einstein IPC
IPC_NAMES = ["ipc_3c273_1001.gif", "ipc_cena_1042.gif", "ipc_sco_1105.gif", "ipc_herx1_1210.gif", "ipc_perseus_1344.gif", "ipc_virgo_1588.gif"]
for i, fn in enumerate(IPC_NAMES):
    s = [(0.5 + rng.gauss(0, 0.12), 0.5 + rng.gauss(0, 0.12), rng.uniform(0.7, 1.6), rng.uniform(0.04, 0.1), 1.0) for _ in range(7)]
    vals = render_xray_field(180, 150, s, None, None, diffuse=0.08)
    write_gif(os.path.join(DATA, "images", fn), 180, 150, vals_to_rgb(vals, 180, 150, VIRIDIS_STOPS if i % 2 else HEAT_STOPS, 0.55))

# ASCA kaynakları (b, h, s enerji bantları)
ASCA_NAMES = [
    "cas113_b.gif", "cas113_h.gif", "cas113_s.gif",
    "cyc120_b.gif", "cyc120_h.gif", "cyc120_s.gif",
    "vel012_b.gif", "vel012_h.gif", "vel012_s.gif",
]
for i, fn in enumerate(ASCA_NAMES):
    s = [(0.5 + rng.gauss(0, 0.08), 0.5 + rng.gauss(0, 0.08), rng.uniform(0.9, 1.9), rng.uniform(0.035, 0.075), 1.0) for _ in range(5)]
    stops = HEAT_STOPS if fn.endswith("_b.gif") else (VIRIDIS_STOPS if fn.endswith("_s.gif") else [(5, 5, 22), (55, 47, 160), (31, 111, 224), (28, 192, 138), (255, 255, 255)])
    vals = render_xray_field(160, 130, s, None, None, diffuse=0.07)
    write_gif(os.path.join(DATA, "images", fn), 160, 130, vals_to_rgb(vals, 160, 130, stops, 0.55))

print("4/6 HEASARC metin belgeleri ve katalog dökümleri üretiliyor...")
README_TEXT = """This is NASA/HEASARC's Anonymous ftp Area on legacy.gsfc.nasa.gov

 NOTICES AND WARNINGS

(1) At certain times, particularly during weekday daytime (in the Eastern Time
Zone of the US) hours, many users will be copying files: please be considerate
of other users, and do not initiate more than 1 or 2 parallel sessions,
especially requesting datasets from the same filesystems, e.g., RXTE, as
this may reduce system response times (for everyone including the person with
multiple sessions!) considerably.

(2) The HEASARC ftp server may be disabled for your site. Even if so, you can
still access the contents of our ftp area via the http (web) server; on
the Web, the top-level of the ftp area is: https://heasarc.gsfc.nasa.gov/FTP/

This online service is maintained by the HEASARC (High Energy Astrophysics
Science Archival Research Center), a facility of the Astrophysics Science
Division (NASA/Goddard Space Flight Center) and the High Energy Astrophysics
Division (Smithsonian Astrophysical Observatory).

If using this service has made a significant contribution to your research
project, we would appreciate your making the following acknowledgment in any
resulting publication: "This research has made use of data obtained through
the High Energy Astrophysics Science Archive Research Center Online Service,
provided by the NASA/Goddard Space Flight Center."
"""

def wtxt(rel, content):
    p = os.path.join(DATA, "text", rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(content)

wtxt("README", README_TEXT)
wtxt("FTP_HINTS", """NASA/HEASARC Anonymous FTP İpuçları (FTP_HINTS)
================================================

1. Bağlantı: https://heasarc.gsfc.nasa.gov/FTP/
2. Nezaket kuralı: Aynı anda en fazla 1-2 paralel oturum açınız.
3. FITS dosyaları: Çoğu astronomik veri FITS 4.0 biçimindedir ve NasaFTPOS
   FITS görüntüleyicisi ile doğrudan tarayıcıda açılabilir.
4. Katalog dökümleri: /FTP/heasarc/dbase/dump/ altında düz metin ve .gz
   biçiminde bulunur.
5. Örnek dosyalar: /FTP/heasarc/hera/sample_files/ altında sample.table.fits
   ve sample.image.fits bulunur.
""")
wtxt("FTP_ARTICLE", """HEASARC Çevrimiçi Arşivine Genel Bakış
====================================
NASA Yüksek Enerji Astrofiziği Bilim Arşivi Araştırma Merkezi (HEASARC),
X-ışını, gama ışını ve aşırı morötesi gözlemevlerinin 50 yılı aşkın
gözlem verilerini, kataloglarını, kalibrasyon veritabanını (CALDB) ve
HEASoft/CFITSIO çözümleme yazılımlarını barındırır.

Bu masaüstü uygulaması (NasaFTPOS), tamamen tarayıcınızda ve herhangi bir
sunucu gerektirmeyen statik web sayfası biçiminde çalışır. FITS okuma,
görüntü işleme, 28 NASA çözümleme programı, paket açma ve yerel sanal disk
işlemleri doğrudan tarayıcınızda yürütülür.
""")
wtxt("fits_standard.txt", """FITS (Flexible Image Transport System) 4.0 Özeti
==================================================
FITS, gökbilimde kullanılan evrensel bilimsel veri ve görüntü biçimidir.

- Her FITS dosyası 2880 baytlık bloklar halinde düzenlenir.
- Birincil HDU SIMPLE = T, BITPIX ve NAXIS anahtarlarını içerir.
- Görüntü dizileri NAXIS1 x NAXIS2 boyutlarında big-endian sayılardır.
- İkili tablolar (BINTABLE) XTENSION='BINTABLE', TFIELDS, TTYPE*, TFORM*
  sütun tanımları ve satır verilerini içerir.
- Gök koordinatları WCS (RA---TAN / DEC--TAN) başlık anahtarlarıyla
  piksel konumundan sağ açıklık ve dik açıklığa dönüştürülür.
""")
wtxt("wisconsin_ReadMe.txt", """Wisconsin Yumuşak X-ışını Gökyüzü Haritaları
============================================
HEAO-1, SAS-3 ve Wisconsin roket deneyleriyle elde edilen 0.5-2 keV yumuşak
X-ışını tüm gökyüzü haritalarıdır. Bu klasördeki FITS dosyaları NasaFTPOS
içinde doğrudan boyanıp incelenebilir.
""")
wtxt("software_tools_README.txt", """NASA/HEASARC Yazılım Araçları
=============================
PIMMS 4.15b      : X-ışını ve gama ışını sayaç dönüşüm programı
Viewing 3.4d    : Uydu gözlenebilirlik pencereleri hesabı
McCammon ISM    : Yıldızlararası X-ışını soğurma kesitleri
CFITSIO 4.8.0   : FITS dosya standardı C kütüphanesi
HEASoft heatools: ftlist, ftstat, ftselect, ftcalc, ftsort, ftmerge, ...
""")
wtxt("cfitsio_README.txt", """CFITSIO 4.8.0 — FITS Dosya Giriş/Çıkış Kütüphanesi
===================================================
fitsverify 4.22, fpack, funpack, fitscopy ve imcopy CFITSIO temel alınarak
geliştirilmiştir. Tüm bu araçlar NasaFTPOS içinde yerleşik olarak çalışır.
""")
wtxt("caldb_README.txt", """HEASARC Kalibrasyon Veritabanı (CALDB)
=======================================
CALDB, Chandra, XMM-Newton, Swift, Fermi, NICER, NuSTAR, XRISM, IXPE,
ROSAT, Suzaku ve INTEGRAL aletlerinin tepki, etkin alan ve kalibrasyon
dosyalarını içerir.
""")

# Dizin ağacındaki her metin dosyasının statik bir karşılığı olsun. Bu
# dosyalar canlı NASA arşivinin tamamı değildir; NasaFTPOS'un yerleşik,
# çevrimdışı kullanılabilen kısa görev özetleridir.
for mission in ["FERMI", "CHANDRA", "SWIFT", "XRISM", "IXPE", "NICER", "XMM", "COSI"]:
    wtxt(f"README_{mission}", f"""NasaFTPOS yerleşik görev özeti: {mission}
========================================
Bu dosya, statik arşiv gezintisinde görev klasörünün kısa tanıtımını
sağlar. Tam NASA görev belgesi için canlı HEASARC arşivine veya NASA'nın
özgün görev sayfasına başvurabilirsiniz.

Görev klasörü: {mission.lower()}/
""")
for source_name in ["xsctns.for", "totlxs.for", "sigism.for"]:
    wtxt(source_name, f"""NasaFTPOS yerleşik kaynak özeti: {source_name}
==========================================
McCammon yıldızlararası soğurma kesitleri hesabının statik arşivdeki
kaynak dosyası için kısa özet. Tam Fortran kaynağı NASA HEASARC'tan
alınabilir; bu özet çevrimdışı metin önizlemesi sağlar.
""")

# Gerçek astronomik katalog dökümleri
wtxt("heasarc_master.dat", """# HEASARC Master Katalog Listesi (heasarc_master)
# name                 | mission  | entries  | description
chanmaster            | chandra  | 14820    | Chandra Gözlem Kataloğu
xmmmaster             | xmm      | 11450    | XMM-Newton Gözlem Kataloğu
swiftmastr            | swift    | 198400   | Swift Gözlem Kataloğu
fermigbrst            | fermi    | 3912     | Fermi GBM Gama Işını Patlamaları
rosmaster             | rosat    | 31500    | ROSAT Gözlem Kataloğu
numaster              | nustar   | 6420     | NuSTAR Gözlem Kataloğu
nicermastr            | nicer    | 4890     | NICER Gözlem Kataloğu
xrismmastr            | xrism    | 412      | XRISM Gözlem Kataloğu
einstenmaster         | einstein | 7800     | Einstein Gözlem Kataloğu
ascamaster            | asca     | 3490     | ASCA Gözlem Kataloğu
sao                   | heasarc  | 258997   | SAO Yıldız Kataloğu
hyg                   | heasarc  | 119614   | HYG Parlak Yıldızlar Kataloğu
ngc                   | heasarc  | 7840     | Yeni Genel Katalog (NGC)
""")
with gzip.open(os.path.join(DATA, "text", "heasarc_master.dat.gz"), "wb") as f:
    f.write(open(os.path.join(DATA, "text", "heasarc_master.dat"), "rb").read())

wtxt("heasarc_sao.dat", """# SAO Yıldız Kataloğu (parlak X-ışını ve optik referans yıldızlar)
# SAO   | Name       | RA (J2000) | Dec (J2000) | Vmag | Spec | Dist(pc)
108892  | Sirius A   | 101.287    | -16.716     | -1.46| A1V  | 2.64
65679   | Vega       | 279.235    | +38.784     | 0.03 | A0V  | 7.68
67174   | Capella    | 079.172    | +45.998     | 0.08 | G8III| 13.1
113963  | Polaris    | 037.954    | +89.264     | 1.98 | F7Ib | 133
45989   | Aldebaran  | 068.980    | +16.509     | 0.85 | K5III| 20.4
14118   | Rigel      | 078.634    | -08.202     | 0.13 | B8Ia | 260
112921  | Antares    | 247.352    | -26.432     | 1.06 | M1Ib | 170
100944  | Spica      | 201.298    | -11.161     | 0.97 | B1V  | 77
25110   | Betelgeuse | 088.793    | +07.407     | 0.45 | M2Ib | 222
64024   | Proxima Cen| 217.429    | -62.679     | 11.05| M5.5 | 1.30
""")
with gzip.open(os.path.join(DATA, "text", "heasarc_sao.dat.gz"), "wb") as f:
    f.write(open(os.path.join(DATA, "text", "heasarc_sao.dat"), "rb").read())

wtxt("heasarc_3xmm.dat", """# 3XMM-DR14 XMM-Newton X-ışını Kaynak Kataloğu (seçilmiş parlak kaynaklar)
# 3XMM       | RA        | Dec      | Flux(0.5-12 keV) | DetML | ObsID
3XMM J053431| 083.6331  | +22.0145 | 8.42e-09         | 1420  | 069318
3XMM J165355| 253.5006  | -39.8458 | 1.18e-09         | 980   | 040278
3XMM J195232| 298.4437  | +10.1613 | 6.91e-10         | 845   | 050242
3XMM J004244| 010.6847  | +41.2687 | 2.45e-11         | 312   | 069572
3XMM J125604| 194.0465  | -21.9823 | 3.14e-10         | 610   | 050620
3XMM J174514| 266.4168  | -29.0078 | 5.72e-10         | 1120  | 030422
3XMM J012350| 020.4875  | +13.7080 | 4.10e-12         | 185   | 074839
3XMM J033652| 054.6200  | +00.6205 | 2.88e-11         | 420   | 065056
""")
wtxt("heasarc_chanmaster.dat", """# Chandra Gözlem Kataloğu (chanmaster)
# ObsID | Target           | RA       | Dec      | Exposure(ks) | Instrument
1021   | Crab Nebula      | 083.6331 | +22.0145 | 24.8         | ACIS-S
1204   | Cassiopeia A     | 350.8500 | +58.8150 | 49.1         | ACIS-I
1094   | Cygnus Loop      | 312.7500 | +30.6700 | 32.4         | ACIS-I
1655   | 3C 273           | 187.2779 | +02.0523 | 41.2         | HRC-I
1891   | M87 Virgo A      | 187.7059 | +12.3911 | 118.5        | ACIS-S
1412   | Vela Pulsar      | 128.8361 | -45.1764 | 74.0         | ACIS-S
""")
wtxt("heasarc_fermigbrst.dat", """# Fermi GBM Gama Işını Patlama Kataloğu (fermigbrst)
# Trigger    | Name      | Trigger Met | RA       | Dec      | T90(s) | Fluence(erg/cm2)
bn261220945 | GRB 261220| 819106472   | 142.310  | +18.420  | 14.3   | 3.12e-06
bn261218312 | GRB 261218| 818878157   | 311.045  | -24.180  | 42.8   | 8.45e-06
bn261212807 | GRB 261212| 818402124   | 054.912  | +41.305  | 2.1    | 1.04e-06
bn261205419 | GRB 261205| 817763601   | 219.884  | -05.612  | 28.6   | 5.71e-06
bn261124633 | GRB 261124| 816813187   | 088.201  | +62.144  | 61.2   | 1.24e-05
bn261116058 | GRB 261116| 816070027   | 174.550  | -31.890  | 5.4    | 1.89e-06
""")
for name, body in [
    ("sao_par.dat", "ra, r, a, 0.0, 0.0, 360.0, 'Right Ascension J2000'\ndec, r, a, 0.0, -90.0, 90.0, 'Declination J2000'\nvmag, r, a, 9.0, -2.0, 20.0, 'Visual magnitude'\n"),
    ("chanmaster_par.dat", "seq, i, a, 1, 1, 99999, 'Observation sequence number'\nname, s, a, '', , , 'Target name'\nra, r, a, 0.0, 0.0, 360.0, 'Pointing RA'\ndec, r, a, 0.0, -90.0, 90.0, 'Pointing Dec'\n"),
    ("fermigbrst_par.dat", "trigger_name, s, a, '', , , 'GBM trigger ID'\nt90, r, a, 10.0, 0.0, 1000.0, 'T90 duration (s)'\nfluence, r, a, 1e-6, 0.0, 1.0, '10-1000 keV fluence'\n"),
    ("master_par.dat", "name, s, a, '', , , 'Catalog short name'\ndescription, s, a, '', , , 'Catalog description'\n"),
]:
    wtxt(name, body)
for name, body in [
    ("master.db", "DATABASE: master\nTITLE: HEASARC Master Catalog Index\n"),
    ("sao.db", "DATABASE: sao\nTITLE: SAO Star Catalog\nPARAMETERS: ra dec vmag\n"),
    ("chanmaster.db", "DATABASE: chanmaster\nTITLE: Chandra Data Archive\nPARAMETERS: seq name ra dec exposure\n"),
]:
    wtxt(name, body)

print("5/6 HEASARC W3Browse HTML sayfaları üretiliyor...")
def w3browse_html(title, cat_name, desc, cols, rows):
    th = "".join(f"<th>{c}</th>" for c in cols)
    trs = "".join("<tr>" + "".join(f"<td>{v}</td>" for v in r) + "</tr>" for r in rows)
    return f"""<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8" />
<title>HEASARC W3Browse — {title}</title>
<style>
  body {{ font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #12201f; background: #f8fbfa; line-height: 1.5; }}
  header {{ border-bottom: 2px solid #175054; padding-bottom: 10px; margin-bottom: 16px; }}
  h1 {{ margin: 0; font-size: 20px; color: #175054; }}
  .badge {{ display: inline-block; background: #175054; color: #fff; font-size: 11px; padding: 2px 8px; border-radius: 3px; margin-bottom: 6px; }}
  table {{ width: 100%; border-collapse: collapse; font-family: monospace; font-size: 12px; background: #fff; }}
  th, td {{ border: 1px solid #cfd8d6; padding: 6px 8px; text-align: left; }}
  th {{ background: #e4e9e8; color: #0d3437; }}
  tr:nth-child(even) {{ background: #f4f7f6; }}
  footer {{ margin-top: 16px; font-size: 12px; color: #465957; border-top: 1px solid #cfd8d6; padding-top: 8px; }}
</style>
</head>
<body>
  <header>
    <span class="badge">NASA / HEASARC W3Browse · {cat_name}</span>
    <h1>{title}</h1>
    <p>{desc}</p>
  </header>
  <table>
    <thead><tr>{th}</tr></thead>
    <tbody>{trs}</tbody>
  </table>
  <footer>
    Bu görünüm NasaFTPOS yerleşik HEASARC W3Browse katalog kopyasıdır. Canlı bağlantı açıkken doğrudan
    <code>heasarc.gsfc.nasa.gov/W3Browse/{cat_name}</code> üzerinden alınır.
  </footer>
</body>
</html>
"""

WEB_PAGES = {
    "einstein_sssraw.html": w3browse_html(
        "Einstein SSS Raw Catalog", "einstein/sssraw.html",
        "Einstein Gözlemevi Yumuşak X-ışını Spektrometresi (SSS) ham tayf kayıtları kataloğu.",
        ["Seq", "Target", "RA (J2000)", "Dec (J2000)", "Exposure (s)", "Count Rate"],
        [
            ["1001", "3C 273", "187.2779", "+02.0523", "4120", "4.82 cts/s"],
            ["1042", "PKS 2155-304", "329.7169", "-30.2256", "6850", "2.14 cts/s"],
            ["1105", "Sco X-1", "244.9795", "-15.6402", "1240", "38.60 cts/s"],
            ["1210", "Hercules X-1", "254.4575", "+35.3424", "3150", "11.42 cts/s"],
            ["1344", "NGC 1275 (Perseus)", "049.9506", "+41.5117", "5400", "6.95 cts/s"],
            ["1588", "M87 (Virgo A)", "187.7059", "+12.3911", "4780", "3.71 cts/s"],
        ],
    ),
    "chandra_chanmaster.html": w3browse_html(
        "Chandra Data Archive (chanmaster)", "chandra/chanmaster.html",
        "NASA Chandra X-ışını Gözlemevi tüm gözlem kayıtları ve hedef koordinatları.",
        ["ObsID", "Target", "RA", "Dec", "Exposure (ks)", "Detector"],
        [
            ["1021", "Crab Nebula (M1)", "83.6331", "+22.0145", "24.8", "ACIS-S"],
            ["1204", "Cassiopeia A", "350.8500", "+58.8150", "49.1", "ACIS-I"],
            ["1891", "M87", "187.7059", "+12.3911", "118.5", "ACIS-S"],
            ["1412", "Vela Pulsar", "128.8361", "-45.1764", "74.0", "ACIS-S"],
        ],
    ),
    "fermi_fermigbrst.html": w3browse_html(
        "Fermi GBM Burst Catalog (fermigbrst)", "fermi/fermigbrst.html",
        "Fermi Gama Işını Patlama Monitörü tarafından yakalanan gama ışını patlamaları.",
        ["Trigger ID", "GRB", "RA", "Dec", "T90 (s)", "Fluence (erg/cm²)"],
        [
            ["bn261220945", "GRB 261220", "142.310", "+18.420", "14.3", "3.12e-06"],
            ["bn261218312", "GRB 261218", "311.045", "-24.180", "42.8", "8.45e-06"],
            ["bn261212807", "GRB 261212", "054.912", "+41.305", "2.1", "1.04e-06"],
            ["bn261205419", "GRB 261205", "219.884", "-05.612", "28.6", "5.71e-06"],
        ],
    ),
    "rosat_rosmaster.html": w3browse_html(
        "ROSAT Master Observation Catalog", "rosat/rosmaster.html",
        "ROSAT uydu gözlem kataloğu ve X-ışını kaynak tarama özetleri.",
        ["Seq", "Target", "RA", "Dec", "Exposure (s)", "Instrument"],
        [
            ["rh701204n00", "Cygnus Loop", "312.7500", "+30.6700", "18400", "HRI"],
            ["rh800112n00", "Crab Nebula", "083.6331", "+22.0145", "9200", "HRI"],
            ["wp600412n00", "All-Sky Survey", "180.0000", "+00.0000", "40200", "PSPC"],
        ],
    ),
    "xmm_xmmslews.html": w3browse_html(
        "XMM-Newton Slew Survey (XMMSLEWCLN)", "xmm/xmmslews.html",
        "XMM-Newton tarama gözlemlerindeki parlak X-ışını kaynakları kataloğu.",
        ["XMMSL", "Name", "RA", "Dec", "Rate (cts/s)", "Hardness"],
        [
            ["XMMSL1 J053432", "Crab", "083.6331", "+22.0145", "112.40", "0.52"],
            ["XMMSL1 J165356", "Sco X-1", "253.5006", "-39.8458", "48.15", "0.31"],
            ["XMMSL1 J195233", "Cyg X-1", "298.4437", "+10.1613", "19.82", "0.74"],
        ],
    ),
    "swift_swiftmastr.html": w3browse_html(
        "Swift Master Observation Catalog", "swift/swiftmastr.html",
        "Swift Gama Işını Patlama görevi XRT/UVOT/BAT gözlem kayıtları.",
        ["ObsID", "Target", "RA", "Dec", "Exposure (s)", "XRT Mode"],
        [
            ["00014951001", "GRB 261220", "142.310", "+18.420", "1840", "PC"],
            ["00095821002", "Crab Nebula", "083.6331", "+22.0145", "4210", "WT"],
            ["00033442001", "Cyg X-1", "299.5903", "+35.2016", "2950", "PC"],
        ],
    ),
    "heasarc_master.html": w3browse_html(
        "HEASARC Master Catalog Index", "heasarc/master.html",
        "HEASARC çevrimiçi taranabilir tüm astronomik katalogların dizini.",
        ["Catalog", "Mission", "Records", "Description"],
        [
            ["chanmaster", "Chandra", "14,820", "Chandra Gözlem Kataloğu"],
            ["xmmmaster", "XMM-Newton", "11,450", "XMM-Newton Gözlem Kataloğu"],
            ["fermigbrst", "Fermi", "3,912", "Fermi GBM Gama Patlamaları"],
            ["swiftmastr", "Swift", "198,400", "Swift Gözlem Kataloğu"],
            ["rosmaster", "ROSAT", "31,500", "ROSAT Gözlem Kataloğu"],
        ],
    ),
}
for fn, html in WEB_PAGES.items():
    with open(os.path.join(DATA, "web", fn), "w", encoding="utf-8") as f:
        f.write(html)

print("6/6 Gerçekçi HEASARC arşiv dizin ağacı (archive-index.json) üretiliyor...")

# Gerçek NASA HEASARC /FTP/ kök dizini (canlı HEASARC arşivinden doğrulanmış tarihler!)
def d(name, m):
    return {"n": name, "d": True, "m": m, "b": None}

def fl(name, m, b):
    return {"n": name, "d": False, "m": m, "b": b}

ARCHIVE_INDEX = {
    "": [
        d("agile", "2010-01-19 12:34"), d("ams02", "2026-05-04 12:36"), d("arcus", "2018-09-11 14:01"),
        d("ariel5", "2001-03-19 09:39"), d("asca", "2002-11-03 14:47"), d("astroe", "2003-10-09 14:20"),
        d("astroe2", "2018-06-12 16:36"), d("axaf", "1998-05-15 10:25"), d("bbxrt", "2008-09-18 09:26"),
        d("blackcat", "2026-10-19 14:43"), d("burstcube", "2025-08-08 13:44"), d("caldb", "2025-09-26 11:05"),
        d("calet", "2025-08-08 16:05"), d("chandra", "2005-03-14 09:56"), d("compton", "2007-11-16 09:19"),
        d("conx", "2002-05-09 08:53"), d("copernicus", "2000-10-02 10:53"), d("cosb", "2021-03-30 10:40"),
        d("cosi", "2026-04-17 13:24"), d("dev", "1997-05-03 07:00"), d("develop", "1997-05-03 07:00"),
        d("dxs", "2009-04-02 14:35"), d("einstein", "2017-05-23 10:22"), d("euve", "2001-03-27 09:30"),
        d("exosat", "2000-05-17 10:18"), d("fermi", "2026-12-03 11:15"), d("fits_info", "2011-03-03 15:43"),
        d("ginga", "2018-06-12 16:12"), d("glowbug", "2025-08-14 15:21"), d("halosat", "2021-02-12 12:06"),
        d("heao1", "2000-03-17 14:31"), d("heao3", "2019-12-20 10:08"), d("heasarc", "2026-07-07 10:27"),
        d("hete2", "2017-08-10 16:18"), d("hitomi", "2018-06-12 16:29"), d("integral", "2020-01-02 10:21"),
        d("ixpe", "2022-11-30 14:57"), d("lpf", "2018-02-06 15:30"), d("maxi", "2019-10-07 10:55"),
        d("nicer", "2026-08-11 11:19"), d("nustar", "2015-02-06 19:42"), d("oso8", "2001-03-19 09:40"),
        d("pueo", "2025-12-16 14:58"), d("rosat", "2012-10-31 16:07"), d("rxte", "2012-07-24 11:02"),
        d("sas2", "2019-10-07 10:48"), d("sas3", "2003-06-02 16:52"), d("sax", "2010-01-19 11:34"),
        d("software", "2026-08-17 09:54"), d("srg", "2021-12-07 16:21"), d("starburst", "2025-11-17 14:41"),
        d("suzaku", "2018-06-12 16:36"), d("swift", "2026-12-10 09:36"), d("temp", "2020-08-24 12:16"),
        d("vela5b", "2000-03-09 14:37"), d("veritas", "2022-11-08 18:09"), d("xlcalibur", "2025-08-05 14:53"),
        d("xmm", "2026-05-10 20:38"), d("xqc", "2020-06-15 22:54"), d("xrayback", "2008-04-04 08:26"),
        d("xrism", "2026-12-16 17:05"),
        fl("FTP_ARTICLE", "2007-07-25 09:04", 22500),
        fl("FTP_HINTS", "2007-07-25 09:00", 2150),
        fl("README", "2007-04-04 12:55", 6300),
    ],
    "heasarc/": [
        d("dbase", "2026-07-07 10:27"), d("hera", "2024-03-11 15:10"), d("software", "2022-06-14 11:20"),
        d("docs", "2025-05-19 08:44"),
        fl("README", "2026-01-10 09:00", 4120),
    ],
    "heasarc/hera/": [
        d("sample_files", "2011-05-09 16:01"),
        fl("README", "2011-05-09 16:00", 1850),
    ],
    "heasarc/hera/sample_files/": [
        fl("sample.image.fits", "2002-04-25 11:33", 259200),
        fl("sample.table.fits", "2011-05-09 16:01", 86400),
    ],
    "heasarc/dbase/": [
        d("dump", "2026-07-07 10:27"), d("pr_files", "2026-06-28 14:12"), d("db_files", "2026-06-28 14:10"),
    ],
    "heasarc/dbase/dump/": [
        fl("heasarc_master.dat.gz", "2026-07-05 04:12", 48200),
        fl("heasarc_sao.dat.gz", "2026-07-05 04:15", 14840),
        fl("heasarc_3xmm.dat", "2026-07-05 04:18", 5120),
        fl("heasarc_chanmaster.dat", "2026-07-05 04:20", 4280),
        fl("heasarc_fermigbrst.dat", "2026-07-05 04:22", 3120),
    ],
    "heasarc/dbase/pr_files/": [
        fl("master_par.dat", "2026-06-28 12:00", 640),
        fl("sao_par.dat", "2026-06-28 12:00", 512),
        fl("chanmaster_par.dat", "2026-06-28 12:00", 740),
        fl("fermigbrst_par.dat", "2026-06-28 12:00", 810),
    ],
    "heasarc/dbase/db_files/": [
        fl("master.db", "2026-06-28 12:00", 256),
        fl("sao.db", "2026-06-28 12:00", 192),
        fl("chanmaster.db", "2026-06-28 12:00", 240),
    ],
    "heasarc/software/": [
        fl("Astro.tar.gz", "2004-08-12 10:00", 48200),
        fl("DateConverter.tar.gz", "2003-05-14 09:22", 32100),
        fl("HDBtools.tar.gz", "2005-02-18 13:10", 94200),
    ],
    "fermi/": [
        d("data", "2026-12-03 11:15"), d("lat", "2026-12-02 18:30"), d("gbm", "2026-12-03 11:14"),
        fl("README_FERMI", "2026-11-20 12:00", 3420),
    ],
    "fermi/data/": [
        d("gbm", "2026-12-03 11:15"), d("lat", "2026-12-01 09:00"),
    ],
    "fermi/data/gbm/": [
        d("triggers", "2026-12-03 11:15"),
    ],
    "fermi/data/gbm/triggers/": [
        d("2024", "2024-12-31 23:55"),
        d("2025", "2025-12-31 23:58"),
        d("2026", "2026-12-24 09:30"),
    ],
    "fermi/data/gbm/triggers/2026/": [d(b, "2026-12-22 14:20") for b in BURSTS_2026],
    "fermi/data/gbm/triggers/2025/": [d(b, "2025-12-29 08:15") for b in BURSTS_2025],
    "maxi/": [
        d("data", "2019-10-07 10:55"), d("products", "2022-03-15 14:20"),
    ],
    "maxi/data/": [
        d("allskymaps", "2022-04-02 11:10"),
    ],
    "maxi/data/allskymaps/": [
        d("ssc2years", "2022-04-02 11:10"),
    ],
    "maxi/data/allskymaps/ssc2years/": [
        fl("mx_mjd55060_55800_ssc_a.png", "2014-05-12 10:00", 38400),
        fl("mx_mjd55800_56520_ssc_a.png", "2016-05-18 10:00", 38900),
        fl("mx_mjd56520_57240_ssc_a.png", "2018-05-22 10:00", 39100),
        fl("mx_mjd57240_57960_ssc_a.png", "2020-06-01 10:00", 39500),
        fl("mx_mjd57960_58680_ssc_a.png", "2022-04-02 10:00", 39800),
        fl("mx_mjd58680_59400_ssc_a.png", "2022-04-02 10:05", 40100),
        fl("mx_mjd55060_55800_ssc_a_lrg.png", "2014-05-12 10:00", 168400),
    ],
    "xrayback/": [
        d("wisconsin", "2008-04-04 08:42"), d("heao1", "2002-06-11 12:00"), d("sas3", "2003-06-02 16:52"),
    ],
    "xrayback/wisconsin/": [
        fl("README", "2008-03-28 13:24", 2500),
        fl("ReadMe.txt", "2008-04-04 08:42", 2560),
        fl("b_0_rat.fits", "2008-03-28 12:47", 71680),
        fl("c_0_rat.fits", "2008-03-28 12:47", 71680),
        fl("wisconsin_soft_xray.fits", "2008-03-28 12:47", 103680),
        fl("i_0_rat.fits", "2008-03-28 12:47", 71680),
        fl("m_0_rat.fits", "2008-03-28 12:47", 71680),
    ],
    "rosat/": [
        d("data", "2012-10-31 16:07"), d("caldb", "2001-11-12 09:15"), d("software", "2000-05-18 14:20"),
    ],
    "rosat/data/": [
        d("hri", "2001-09-14 16:40"),
    ],
    "rosat/data/hri/": [
        d("images", "2001-09-14 16:40"),
    ],
    "rosat/data/hri/images/": [
        d("fits", "2001-09-14 16:40"),
    ],
    "rosat/data/hri/images/fits/": [
        fl("rh701204n00_img.fits", "2001-09-14 15:10", 102400),
        fl("rh800112n00_img.fits", "2001-09-14 15:12", 102400),
        fl("rosat_hri_cyg.fits", "2001-09-14 15:15", 103680),
    ],
    "einstein/": [
        d("data", "2017-05-23 10:22"), d("docs", "2001-04-12 08:30"),
    ],
    "einstein/data/": [
        d("hri", "2017-05-23 10:22"), d("ipc", "2001-06-18 11:00"),
    ],
    "einstein/data/hri/": [
        d("imag_gif", "2001-06-18 11:20"),
    ],
    "einstein/data/hri/imag_gif/": [
        fl(fn, "2001-06-18 11:20", 24800) for fn in HRI_NAMES
    ],
    "einstein/data/ipc/": [
        d("imag_gif", "2001-06-18 11:25"),
    ],
    "einstein/data/ipc/imag_gif/": [
        fl(fn, "2001-06-18 11:25", 26500) for fn in IPC_NAMES
    ],
    "asca/": [
        d("data", "2002-11-03 14:47"), d("caldb", "2001-08-22 10:10"),
    ],
    "asca/data/": [
        d("ascasis", "2001-10-15 13:45"),
    ],
    "asca/data/ascasis/": [
        fl(fn, "2001-10-15 13:45", 22400) for fn in ASCA_NAMES
    ],
    "software/": [
        d("fitsio", "2024-02-14 16:00"), d("lheasoft", "2026-08-17 09:54"),
        d("tools", "2024-11-05 11:20"), d("ism_xsections", "2003-09-18 14:00"),
        d("plasma_codes", "2022-01-19 10:00"), d("conda", "2024-06-10 15:00"),
        fl("README", "2025-04-10 09:00", 3120),
    ],
    "software/tools/": [
        fl("README.txt", "2024-11-05 11:20", 1850),
        fl("pimms4_15b.tar.gz", "2023-04-12 18:20", 42000),
        fl("viewing3_4d.tar.gz", "2021-09-08 15:40", 38900),
    ],
    "software/fitsio/": [d("c", "2024-02-14 16:00")],
    "software/fitsio/c/": [
        fl("README.txt", "2024-02-14 16:00", 2400),
        fl("cfitsio-4.8.0.tar.gz", "2024-02-14 16:00", 52400),
    ],
    "software/lheasoft/": [d("release", "2026-08-17 09:54")],
    "software/lheasoft/release/": [d("src", "2026-08-17 09:54")],
    "software/lheasoft/release/src/": [d("heatools", "2026-08-17 09:54"), d("heacore", "2026-08-17 09:50")],
    "software/lheasoft/release/src/heatools/": [
        fl("README.txt", "2026-08-17 09:54", 2890),
        d("ftlist", "2026-08-17 09:50"), d("ftstat", "2026-08-17 09:50"),
        d("ftselect", "2026-08-17 09:50"), d("ftcalc", "2026-08-17 09:50"),
        d("ftsort", "2026-08-17 09:50"), d("ftmerge", "2026-08-17 09:50"),
    ],
    "software/ism_xsections/": [d("mccammon", "2003-09-18 14:00")],
    "software/ism_xsections/mccammon/": [
        fl("xsctns.for", "1999-05-10 11:00", 8400),
        fl("totlxs.for", "1999-05-10 11:00", 4120),
        fl("sigism.for", "1999-05-10 11:00", 3850),
    ],
    "fits_info/": [
        fl("fits_standard.txt", "2011-03-03 15:43", 2640),
        fl("README", "2011-03-03 15:40", 1200),
    ],
    "caldb/": [
        fl("README.txt", "2025-09-26 11:05", 1680),
        d("chandra", "2025-09-20 14:00"), d("swift", "2025-09-22 10:30"),
        d("nicer", "2025-09-24 16:15"), d("xrism", "2025-09-26 11:05"),
    ],
    "chandra/": [d("data", "2005-03-14 09:56"), d("caldb", "2025-09-20 14:00"), fl("README_CHANDRA", "2025-01-10 10:00", 2200)],
    "swift/": [d("data", "2026-12-10 09:36"), d("caldb", "2025-09-22 10:30"), fl("README_SWIFT", "2026-10-01 08:00", 1950)],
    "xrism/": [d("data", "2026-12-16 17:05"), d("caldb", "2025-09-26 11:05"), fl("README_XRISM", "2026-11-15 12:00", 2100)],
    "ixpe/": [d("data", "2026-09-12 10:20"), d("caldb", "2025-08-14 11:00"), fl("README_IXPE", "2026-04-20 09:30", 1720)],
    "nicer/": [d("data", "2026-08-11 11:19"), d("caldb", "2025-09-24 16:15"), fl("README_NICER", "2026-06-12 14:00", 1840)],
    "xmm/": [d("data", "2026-05-10 20:38"), d("caldb", "2025-07-18 10:00"), fl("README_XMM", "2026-03-11 09:00", 1920)],
    "nustar/": [d("data", "2026-07-22 15:40"), d("caldb", "2025-06-19 13:00")],
    "cosi/": [d("data", "2026-04-17 13:24"), fl("README_COSI", "2026-04-17 13:20", 1540)],
}

# Bir dizin bağlantısı listede varsa, o dizinin statik karşılığı da bulunmalı.
# Boş görünen görev/kaynak klasörleri hata yerine boş liste gösterir.
for _parent, _entries in list(ARCHIVE_INDEX.items()):
    for _entry in _entries:
        if _entry["d"]:
            ARCHIVE_INDEX.setdefault(_parent + _entry["n"] + "/", [])

with open(os.path.join(DATA, "archive-index.json"), "w", encoding="utf-8") as f:
    json.dump({"generatedAt": "2026-12-24T09:45:00Z", "dirs": ARCHIVE_INDEX}, f, ensure_ascii=False)

print("7/7 Yazılım paketleri (.tar.gz / .tar) üretiliyor...")
import io, tarfile

PKG_DIR = os.path.join(DATA, "packages")
os.makedirs(PKG_DIR, exist_ok=True)

def write_tar_archive(rel_name, files_dict, compress=True):
    buf = io.BytesIO()
    mode = "w:gz" if compress else "w"
    with tarfile.open(fileobj=buf, mode=mode) as tf:
        for arcname, text in files_dict.items():
            raw = text.encode("utf-8")
            ti = tarfile.TarInfo(name=arcname)
            ti.size = len(raw)
            ti.mtime = 1766579100
            ti.mode = 0o644
            tf.addfile(ti, io.BytesIO(raw))
    out_path = os.path.join(PKG_DIR, rel_name)
    with open(out_path, "wb") as f:
        f.write(buf.getvalue())
    return len(buf.getvalue())

PKG_SIZES = {}
PKG_SIZES["cfitsio-4.8.0.tar.gz"] = write_tar_archive("cfitsio-4.8.0.tar.gz", {
    "cfitsio-4.8.0/README": "CFITSIO 4.8.0 — NASA HEASARC FITS Dosya Kütüphanesi\n\nsunucusuz statik NasaFTPOS surumuyle uyumlu baslik ve arac ozetidir.\nfitsverify, fpack, funpack, fitscopy ve imcopy CFITSIO standardini kullanir.\n",
    "cfitsio-4.8.0/fitsio.h": "/* CFITSIO 4.8.0 temel FITS C baslik tanimlari */\n#ifndef FITSIO_H\n#define FITSIO_H\n#define FLEN_CARD 81\n#define FLEN_KEYWORD 72\n#define FLEN_VALUE 71\n#define FLEN_COMMENT 73\n#define FLEN_ERRMSG 81\n#define FLEN_STATUS 31\nint ffopen(void **fptr, const char *filename, int mode, int *status);\nint ffclos(void *fptr, int *status);\n#endif\n",
    "cfitsio-4.8.0/checksum.c": "/* Seaman, Pence & Rots (2000) FITS CHECKSUM / DATASUM algoritmasi */\n/* NasaFTPOS src/lib/fitsWrite.ts icinde birebir uygulanmistir. */\n",
    "cfitsio-4.8.0/drvrfile.c": "/* CFITSIO yerel ve URL FITS surucusu */\n",
    "cfitsio-4.8.0/utilities/fitsverify.c": "/* fitsverify 4.22 FITS standart denetleyicisi */\n",
    "cfitsio-4.8.0/utilities/fpack.c": "/* fpack / funpack FITS tile compression (RICE_1 / GZIP_1) */\n",
    "cfitsio-4.8.0/utilities/fitscopy.c": "/* fitscopy CFITSIO genel kopyalama ve suzme araci */\n",
})
PKG_SIZES["pimms4_15b.tar.gz"] = write_tar_archive("pimms4_15b.tar.gz", {
    "pimms4_15b/README.txt": "PIMMS 4.15b — Portable Interactive Multi-Mission Simulator\nNASA HEASARC / GSFC\n\n135 gozlemevi ve dedektor icin sayim hizi ve aki donusumu.\nNasaFTPOS icinde 135 aletin tamami tarayici ici yerel fizik motoruyla calisir.\n",
    "pimms4_15b/src/pimms.f": "C     PIMMS 4.15b ana Fortran kaynak ozeti\n      PROGRAM PIMMS\n      PRINT *, 'PIMMS 4.15b - NASA HEASARC'\n      END\n",
    "pimms4_15b/data/pms_mssn.lst": "CHANDRA ACIS-I\nCHANDRA ACIS-S\nXMM PN MEDIUM\nSWIFT XRT PC\nNICER\nNUSTAR\nXRISM RESOLVE OPEN\nIXPE OPEN\nNEWATHENA XIFU OPEN\nROSAT PSPC OPEN\nEINSTEIN IPC\nASCA SIS\nSUZAKU XIS FI\nHITOMI SXS OPEN\nMAXI GSC\nINTEGRAL ISGRI\n",
    "pimms4_15b/data/pms_banner.txt": "PIMMS 4.15b — HEASARC Mission Count Rate Simulator\n",
})
PKG_SIZES["viewing3_4d.tar.gz"] = write_tar_archive("viewing3_4d.tar.gz", {
    "viewing3_4d/README.txt": "Viewing 3.4d — NASA HEASARC Gozlenebilirlik Hesaplayicisi\n\nChandra, XMM-Newton, Swift, NICER, NuSTAR, IXPE, XRISM, HST, JWST ve yer teleskopu\nicin Gunes, Ay, Dunya ve SAA kosullarina gore gozlem pencereleri hesaplar.\n",
    "viewing3_4d/src/viewing.f": "C     Viewing 3.4d gorunurluk penceresi Fortran kaynak ozeti\n      PROGRAM VIEWING\n      PRINT *, 'Viewing 3.4d - NASA HEASARC'\n      END\n",
    "viewing3_4d/doc/mission_constraints.txt": "CHANDRA : Sun pitch 45-175 deg, Moon > 12 deg\nXMM     : Sun pitch 70-110 deg\nJWST    : L2 halo, solar elongation 85-135 deg\nXRISM   : LEO ~570 km, Sun > 45 deg\nHST     : Sun > 50 deg, Moon > 23 deg\n",
})
PKG_SIZES["zoo210.tar.gz"] = write_tar_archive("zoo210.tar.gz", {
    "zoo210/README": "Zoo 2.10 — 1990'lar arşivleme aracı (C kaynak özeti).\n",
    "zoo210/zoo.c": "/* Zoo 2.10 arsivleyici */\n#include <stdio.h>\nint main(void) { puts(\"Zoo 2.10 archive utility\"); return 0; }\n",
})
PKG_SIZES["Astro.tar.gz"] = write_tar_archive("Astro.tar.gz", {
    "Astro/README": "Astro Perl modülleri — Koordinat ve astronomik tarih yardımcıları.\n",
    "Astro/Astro/Time.pm": "package Astro::Time;\n# Julian Date, MJD ve UT donusum yordamlari\n1;\n",
    "Astro/Astro/Coords.pm": "package Astro::Coords;\n# J2000 RA/Dec ve galaktik koordinat donusumu\n1;\n",
})
PKG_SIZES["HDBtools.tar.gz"] = write_tar_archive("HDBtools.tar.gz", {
    "HDBtools/README": "HDBtools — HEASARC veritabani sorgu ve dokum araclari.\n",
    "HDBtools/hdbdump.pl": "#!/usr/bin/perl\n# HEASARC veritabani dokum yardimcisi\nprint \"HEASARC HDBtools\\n\";\n",
})
PKG_SIZES["HEASARC-TDAT.tar.gz"] = write_tar_archive("HEASARC-TDAT.tar.gz", {
    "HEASARC-TDAT/README": "HEASARC-TDAT — Tablolu veri tasima bicimi (TDAT) okuyucusu.\n",
    "HEASARC-TDAT/tdat_read.c": "/* TDAT katalog okuyusu */\n",
})
PKG_SIZES["DateConverter.tar.gz"] = write_tar_archive("DateConverter.tar.gz", {
    "DateConverter/README": "DateConverter — Gozlem tarihleri (MJD, Julian Date, ISO-8601) donusturucusu.\n",
    "DateConverter/dateconv.pl": "#!/usr/bin/perl\nuse strict; use warnings;\n# MJD <-> Julian Date donusumu\nprint \"MJD = JD - 2400000.5\\n\";\n",
})
PKG_SIZES["rps-package.tar.gz"] = write_tar_archive("rps-package.tar.gz", {
    "rps-package/README": "RPS — NASA X-isini gozlem onerisi gonderme paketi ozet dosyalari.\n",
    "rps-package/rps.conf": "[rps]\narchive=HEASARC\n",
})
PKG_SIZES["W3Browse7.0.tar.gz"] = write_tar_archive("W3Browse7.0.tar.gz", {
    "W3Browse7.0/README": "W3Browse 7.0 — HEASARC web katalog tarayicisi mimari ozeti.\n",
    "W3Browse7.0/w3b_config.pm": "package W3Browse::Config;\n# HEASARC katalog yapilandirmasi\n1;\n",
})
PKG_SIZES["w3pimms.tar.gz"] = write_tar_archive("w3pimms.tar.gz", {
    "w3pimms/README": "w3pimms — PIMMS web arayuzunun klasik CGI/Perl kaynak ozeti.\n",
    "w3pimms/w3pimms.pl": "#!/usr/bin/perl\nprint \"PIMMS Web Interface (NasaFTPOS)\\n\";\n",
})
PKG_SIZES["rosat_lib.tar"] = write_tar_archive("rosat_lib.tar", {
    "rosat_lib/README": "ROSAT IDL kutuphanesi — HRI ve PSPC goruntu analiz yordamlari.\n",
    "rosat_lib/rosat_read.pro": "; ROSAT FITS goruntu okuma yordami (IDL)\nPRO ROSAT_READ, file\n  PRINT, 'ROSAT Archive Library: ', file\nEND\n",
}, compress=False)

# Boyutları ARCHIVE_INDEX içindeki paket girdilerine yansıt
for entry_list in ARCHIVE_INDEX.values():
    for item in entry_list:
        base = item["n"]
        if base in PKG_SIZES:
            item["b"] = PKG_SIZES[base]

# Yerleşik dosyaların dizin girdilerini ve gerçek boyutlarını da üret.
# Böylece çevrimdışı modda görünen boyut, indirilen dosyanın boyutu ile aynıdır.
LOCAL_DATE = "2026-12-24 09:45"
LOCAL_FILES = {
    "README": "data/text/README",
    "FTP_HINTS": "data/text/FTP_HINTS",
    "FTP_ARTICLE": "data/text/FTP_ARTICLE",
    "heasarc/README": "data/text/README",
    "heasarc/hera/README": "data/text/README",
    "heasarc/hera/sample_files/sample.table.fits": "data/samples/sample.table.fits",
    "heasarc/hera/sample_files/sample.image.fits": "data/samples/sample.image.fits",
    "xrayback/wisconsin/README": "data/text/wisconsin_ReadMe.txt",
    "xrayback/wisconsin/ReadMe.txt": "data/text/wisconsin_ReadMe.txt",
    "xrayback/wisconsin/wisconsin_soft_xray.fits": "data/samples/wisconsin_soft_xray.fits",
    "xrayback/wisconsin/b_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
    "xrayback/wisconsin/c_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
    "xrayback/wisconsin/i_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
    "xrayback/wisconsin/m_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
    "rosat/data/hri/images/fits/rosat_hri_cyg.fits": "data/samples/rosat_hri_cyg.fits",
    "rosat/data/hri/images/fits/rh701204n00_img.fits": "data/samples/rosat_hri_cyg.fits",
    "rosat/data/hri/images/fits/rh800112n00_img.fits": "data/samples/rosat_hri_cyg.fits",
    "chandra/data/crab_xray.fits": "data/samples/crab_xray.fits",
    "chandra/data/chandra_events.fits": "data/samples/chandra_events.fits",
    "xmm/data/m31_xray.fits": "data/samples/m31_xray.fits",
    "fits_info/fits_standard.txt": "data/text/fits_standard.txt",
    "fits_info/README": "data/text/fits_standard.txt",
    "software/README": "data/text/software_tools_README.txt",
    "software/tools/README.txt": "data/text/software_tools_README.txt",
    "software/fitsio/c/README.txt": "data/text/cfitsio_README.txt",
    "software/lheasoft/release/src/heatools/README.txt": "data/text/software_tools_README.txt",
    "caldb/README.txt": "data/text/caldb_README.txt",
}
for mission in ["FERMI", "CHANDRA", "SWIFT", "XRISM", "IXPE", "NICER", "XMM", "COSI"]:
    LOCAL_FILES[f"{mission.lower()}/README_{mission}"] = f"data/text/README_{mission}"
for source_name in ["xsctns.for", "totlxs.for", "sigism.for"]:
    LOCAL_FILES[f"software/ism_xsections/mccammon/{source_name}"] = f"data/text/{source_name}"
for name in ["heasarc_master.dat.gz", "heasarc_sao.dat.gz", "heasarc_3xmm.dat", "heasarc_chanmaster.dat", "heasarc_fermigbrst.dat"]:
    LOCAL_FILES[f"heasarc/dbase/dump/{name}"] = f"data/text/{name}"
for name in ["master_par.dat", "sao_par.dat", "chanmaster_par.dat", "fermigbrst_par.dat"]:
    LOCAL_FILES[f"heasarc/dbase/pr_files/{name}"] = f"data/text/{name}"
for name in ["master.db", "sao.db", "chanmaster.db"]:
    LOCAL_FILES[f"heasarc/dbase/db_files/{name}"] = f"data/text/{name}"
for name in os.listdir(os.path.join(DATA, "images")):
    if name.startswith("mx_"):
        LOCAL_FILES[f"maxi/data/allskymaps/ssc2years/{name}"] = f"data/images/{name}"
    elif name.startswith("hri_"):
        LOCAL_FILES[f"einstein/data/hri/imag_gif/{name}"] = f"data/images/{name}"
    elif name.startswith("ipc_"):
        LOCAL_FILES[f"einstein/data/ipc/imag_gif/{name}"] = f"data/images/{name}"
    elif name.startswith(("cas", "cyc", "vel")):
        LOCAL_FILES[f"asca/data/ascasis/{name}"] = f"data/images/{name}"
    elif name.startswith("bn26"):
        burst = name[:-4]
        LOCAL_FILES[f"fermi/data/gbm/triggers/2026/{burst}/quicklook/glg_lc_all_{name}"] = f"data/images/{name}"
    elif name.startswith("bn25"):
        burst = name[:-4]
        LOCAL_FILES[f"fermi/data/gbm/triggers/2025/{burst}/quicklook/glg_lc_all_{name}"] = f"data/images/{name}"
PACKAGE_PATHS = {
    "Astro.tar.gz": "heasarc/software/Astro.tar.gz",
    "DateConverter.tar.gz": "heasarc/software/DateConverter.tar.gz",
    "HDBtools.tar.gz": "heasarc/software/HDBtools.tar.gz",
    "HEASARC-TDAT.tar.gz": "heasarc/software/HEASARC-TDAT.tar.gz",
    "rps-package.tar.gz": "heasarc/software/rps-package.tar.gz",
    "W3Browse7.0.tar.gz": "heasarc/software/W3Browse7.0.tar.gz",
    "rosat_lib.tar": "rosat/software/idl/rosat_lib.tar",
    "w3pimms.tar.gz": "software/www/w3pimms.tar.gz",
    "zoo210.tar.gz": "software/zoo/zoo210.tar.gz",
    "cfitsio-4.8.0.tar.gz": "software/fitsio/c/cfitsio-4.8.0.tar.gz",
    "pimms4_15b.tar.gz": "software/tools/pimms4_15b.tar.gz",
    "viewing3_4d.tar.gz": "software/tools/viewing3_4d.tar.gz",
}
for name, archive_path in PACKAGE_PATHS.items():
    LOCAL_FILES[archive_path] = f"data/packages/{name}"


def ensure_local_dir(path):
    if not path or path in ARCHIVE_INDEX:
        return
    trimmed = path[:-1]
    if "/" in trimmed:
        parent_trimmed = trimmed.rsplit("/", 1)[0]
        parent = parent_trimmed + "/" if parent_trimmed else ""
        name = trimmed.rsplit("/", 1)[-1]
    else:
        parent, name = "", trimmed
    ensure_local_dir(parent)
    ARCHIVE_INDEX[path] = []
    if not any(e["n"] == name and e["d"] for e in ARCHIVE_INDEX[parent]):
        ARCHIVE_INDEX[parent].append(d(name, LOCAL_DATE))


for archive_path, relative in LOCAL_FILES.items():
    disk_path = os.path.join(PUB, relative)
    if not os.path.isfile(disk_path):
        continue
    parent = archive_path.rsplit("/", 1)[0] + "/" if "/" in archive_path else ""
    ensure_local_dir(parent)
    name = archive_path.rsplit("/", 1)[-1]
    entries = ARCHIVE_INDEX[parent]
    old = next((e for e in entries if e["n"] == name and not e["d"]), None)
    item = old or fl(name, LOCAL_DATE, os.path.getsize(disk_path))
    item.update({"d": False, "b": os.path.getsize(disk_path), "m": item.get("m") or LOCAL_DATE})
    if old is None:
        entries.append(item)

with open(os.path.join(DATA, "archive-index.json"), "w", encoding="utf-8") as f:
    json.dump({"generatedAt": "2026-12-24T09:45:00Z", "dirs": ARCHIVE_INDEX}, f, ensure_ascii=False)

print("Tamamlandı! Üretilen statik varlıklar:")
for dirpath, _, filenames in os.walk(DATA):
    for fn in sorted(filenames):
        fp = os.path.join(dirpath, fn)
        print(f"  {os.path.relpath(fp, ROOT)} ({os.path.getsize(fp):,} B)")
print(f"  public/wallpaper.jpg ({os.path.getsize(os.path.join(PUB, 'wallpaper.jpg')):,} B)")
