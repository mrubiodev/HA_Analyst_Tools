#!/usr/bin/env bash
set -euo pipefail
# No real Docker or service calls: fake command emits state and records exact targets.
export APP_NAME=ha_analyst_tools DEPLOY_PORT=8765 GITHUB_REF=refs/heads/main
export EXPECTED_REVISION=$(git rev-parse HEAD)
export EXPECTED_PREVIOUS_IMAGE=sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
export OLD_ID=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
export MOCK_LOG=$(mktemp)
trap 'rm -f -- "$MOCK_LOG"' EXIT
# Functions inherited by bash running deploy-safe.sh, not the actual Docker daemon.
docker() {
  printf "%s\n" "$*" >> "$MOCK_LOG"
  case "$1" in
   inspect)
    [[ "$*" == *'--format'* ]] || return 1
    case "$5" in
      '{{.Id}}') echo "$OLD_ID";;
      '{{.Image}}') echo "$EXPECTED_PREVIOUS_IMAGE";;
      '{{.State.Running}}') echo true;;
      '{{json .Mounts}}') echo '[]';;
      '{{.HostConfig.Privileged}}') echo false;;
      '{{.HostConfig.RestartPolicy.Name}}') echo unless-stopped;;
      '{{.HostConfig.NetworkMode}}') echo bridge;;
      '{{json .HostConfig.PortBindings}}') echo '{"8080/tcp":[{"HostIp":"","HostPort":"8765"}]}';;
      '{{index .Config.Labels "org.opencontainers.image.revision"}}') echo "$EXPECTED_REVISION";;
      *) echo 'null';;
    esac;;
   image) echo 'null';;
   create) echo lock-id;;
   build) :;;
   run) if [[ "$*" == *'--network none'* ]]; then echo smoke-id; else echo new-id; fi;;
   exec) if [[ "$2" == new-id && "${FAIL_NEW:-0}" == 1 ]]; then return 1; fi;if [[ "$2" == smoke-id && "${FAIL_SMOKE:-0}" == 1 ]]; then return 1; fi;;
   stop|rename|start|rm) :;;
   *) echo 'unexpected mock Docker command' >&2; return 3;;
  esac
}
sleep() { :; }
export -f docker sleep
export PROMOTE=no FAIL_NEW=0 FAIL_SMOKE=0
bash scripts/deploy-safe.sh
! grep -q '^stop ' "$MOCK_LOG"
! grep -q '^rmi ' "$MOCK_LOG"
: > "$MOCK_LOG"
export PROMOTE=yes FAIL_SMOKE=1
if bash scripts/deploy-safe.sh; then echo 'failed smoke should abort' >&2; exit 1; fi
! grep -q '^stop ' "$MOCK_LOG"
: > "$MOCK_LOG"
export FAIL_SMOKE=0 FAIL_NEW=1
if bash scripts/deploy-safe.sh; then echo 'failed candidate health should rollback' >&2; exit 1; fi
grep -qx "stop $OLD_ID" "$MOCK_LOG"
grep -qx 'rm -f new-id' "$MOCK_LOG"
grep -qx "rename $OLD_ID $APP_NAME" "$MOCK_LOG"
grep -qx "start $OLD_ID" "$MOCK_LOG"
! grep -q '^rmi ' "$MOCK_LOG"
: > "$MOCK_LOG"
export FAIL_NEW=0
bash scripts/deploy-safe.sh
grep -qx "stop $OLD_ID" "$MOCK_LOG"
! grep -q '^rmi ' "$MOCK_LOG"
! grep -q "^rm -f $OLD_ID" "$MOCK_LOG"
! grep -q "^start $OLD_ID" "$MOCK_LOG"
echo 'PASS: prepared-only, smoke abort, failed-cutover rollback, successful preservation (mock only)'
