"""What leaves the helper: binary records on stdout, one `wp-desktop: …` line per remark on stderr
(helper/PROTOCOL.md, "stdout: binary records")."""

import json
import os
import struct
import sys
import time

H264, JPEG, JSON = 1, 2, 4


def now_us():
    """CLOCK_MONOTONIC in µs: node's `process.hrtime()` on Linux, so the host may compare them."""
    return time.monotonic_ns() // 1000


def say(line):
    try:
        sys.stderr.write("wp-desktop: " + line + "\n")
        sys.stderr.flush()
    except OSError:
        pass


class Out:
    """The one writer of stdout. Only the main thread writes, so a status and the frame after it stay
    together without a lock."""

    def __init__(self):
        # A library that prints would tear a record apart: the records get a descriptor of their own
        # and whatever else is written to fd 1 goes to stderr.
        self.fd = os.dup(1)
        os.dup2(2, 1)
        self.last = 0

    def _write(self, data):
        view = memoryview(data)
        try:
            while view:
                view = view[os.write(self.fd, view):]
        except OSError:
            os._exit(0)  # nobody reads any more: a capture never outlives its host

    def frame(self, kind, key, pts, payload):
        self.last = pts = max(pts, self.last + 1)
        self._write(struct.pack("<IBBQ", 10 + len(payload), kind, 1 if key else 0, pts) + payload)

    def json(self, obj):
        self.frame(JSON, False, now_us(), json.dumps(obj, ensure_ascii=False).encode())
