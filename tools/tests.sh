#!/bin/zsh
# The full tests in four parts at once, one run at a time on this computer: `tools/tests.sh <folder for the logs>`.
# The time limit is that of CI: this computer is busy with other work then. Whoever comes second waits, for two runs side by side starve each other and tests fail by their time limits alone.
[ -n "$HELD" ] || exec env HELD=1 /usr/bin/lockf -k "${TMPDIR:-/tmp}/helsinki-ride-tests.lock" "$0" "$@"
cd "${0:A:h}/.." || exit 1
to=${1:?folder for the logs}; mkdir -p "$to"; bad=0; parts=()
for i in 1 2 3 4; do npx vitest run --shard=$i/4 --maxWorkers=2 --testTimeout=240000 > "$to/tests$i.log" 2>&1 & parts+=$!; done
for p in $parts; do wait $p || bad=1; done
grep -hE '^ +×|Tests  ' "$to"/tests[1-4].log | cut -c1-200
exit $bad
