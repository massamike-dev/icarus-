#!/usr/bin/env python3
"""Seal verified Play delivery for the owner's one-time local public key.

The public repository's artifact store receives only the authenticated encrypted envelope.
The RSA private key remains protected on the owner's computer. No plaintext candidate is uploaded.
"""
import hashlib
import hmac
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import zipfile

MAGIC = b"ICARUS-SEAL-1\0"
FILES = {"ICARUS-play-candidate.aab", "verification.json", "SHA256SUMS", "SOURCE_COMMIT.txt"}


def openssl(args, payload=None):
    result = subprocess.run(["openssl", *args], input=payload, capture_output=True)
    if result.returncode:
        # Do not report command arguments or raw subprocess errors containing ephemeral key material.
        raise RuntimeError("Candidate encryption failed; no bundle will be delivered.")
    return result.stdout


def seal(directory, public_key, output):
    directory, public_key, output = map(Path, (directory, public_key, output))
    if {p.name for p in directory.iterdir()} != FILES or output.exists():
        raise ValueError("Unexpected candidate files or existing delivery envelope.")
    keys = os.urandom(64)
    iv = os.urandom(16)
    wrapped = openssl(["pkeyutl", "-encrypt", "-pubin", "-inkey", str(public_key),
                       "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256",
                       "-pkeyopt", "rsa_mgf1_md:sha256"], keys)
    with tempfile.TemporaryDirectory() as folder:
        plain = Path(folder) / "verified.zip"
        cipher = Path(folder) / "verified.enc"
        with zipfile.ZipFile(plain, "w", compression=zipfile.ZIP_STORED) as archive:
            for filename in sorted(FILES):
                archive.write(directory / filename, filename)
        openssl(["enc", "-aes-256-cbc", "-K", keys[:32].hex(), "-iv", iv.hex(),
                 "-in", str(plain), "-out", str(cipher)])
        header = MAGIC + struct.pack(">I", len(wrapped)) + wrapped + iv
        ciphertext = cipher.read_bytes()
        tag = hmac.new(keys[32:], header + ciphertext, hashlib.sha256).digest()
        with output.open("xb") as handle:
            handle.write(header + tag + ciphertext)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit("Usage: seal-play-candidate.py delivery public-key output")
    seal(*sys.argv[1:])
