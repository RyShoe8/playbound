"""Bounded OpenRA footer shared by the broker and the offline renderer."""
import struct


def footer(data):
    if len(data) < 20:
        raise ValueError("Missing recording")
    length, close = struct.unpack_from("<ii", data, len(data)-8)
    size = length-4
    if close != -2 or not 0 < size <= 102400 or size+20 >= len(data):
        raise ValueError("Invalid recording")
    if struct.unpack_from("<iii", data, len(data)-size-20) != (-1, 1, size):
        raise ValueError("Invalid framing")
    return data[-size-8:-8]
