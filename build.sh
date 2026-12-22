#!/bin/bash
set -euo pipefail
cd /build
for i in base board ppe linux; do
  if [[ -e "$i" ]]; then echo "Use an empty build volume. Found $i" >&2; exit 1; fi
done
for step in unpack stage prepare-linux tests/board driver tests/qemu; do
  log="/build/${step##*/}.log"
  echo "Running $step"
  bash "/src/$step.sh" >"$log" 2>&1 || { tail -35 "$log"; exit 1; }
  tail -3 "$log"
done
echo "PASS compile-only. No firmware or deployment."
