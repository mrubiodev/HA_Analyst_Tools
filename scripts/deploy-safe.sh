#!/usr/bin/env bash
# Manual existing-container promotion; no new target, volume, network or secret configuration.
set -euo pipefail
: "${APP_NAME:?}" "${DEPLOY_PORT:?}" "${EXPECTED_REVISION:?}" "${EXPECTED_PREVIOUS_IMAGE:?}"
[[ "$APP_NAME" =~ ^[a-z0-9][a-z0-9_-]+$ && "$DEPLOY_PORT" =~ ^[0-9]{1,5}$ && "$EXPECTED_REVISION" =~ ^[0-9a-f]{40}$ && "$EXPECTED_PREVIOUS_IMAGE" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo 'Invalid promotion inputs'; exit 2; }
(( 10#$DEPLOY_PORT > 0 && 10#$DEPLOY_PORT <= 65535 )) || exit 2
[[ "${GITHUB_REF:-}" == refs/heads/main && "$(git rev-parse HEAD)" == "$EXPECTED_REVISION" ]] || { echo 'Promotion requires exact main revision'; exit 2; }
inspect() { docker inspect --type container --format "$1" "$2"; }
old_id=$(inspect '{{.Id}}' "$APP_NAME")
old_image=$(inspect '{{.Image}}' "$old_id")
[[ "$old_image" == "$EXPECTED_PREVIOUS_IMAGE" && "$(inspect '{{.State.Running}}' "$old_id")" == true ]] || { echo 'Previous running image differs: stop'; exit 2; }
# Only replace a simple container matching the prior manual workflow. Compare env/cmd without printing values.
[[ "$(inspect '{{json .Mounts}}' "$old_id")" == '[]' && "$(inspect '{{.HostConfig.Privileged}}' "$old_id")" == false && "$(inspect '{{.HostConfig.RestartPolicy.Name}}' "$old_id")" == unless-stopped ]] || { echo 'Custom runtime configuration: stop'; exit 2; }
old_network=$(inspect '{{.HostConfig.NetworkMode}}' "$old_id")
[[ "$old_network" == default || "$old_network" == bridge ]] || { echo 'Custom network: stop'; exit 2; }
for field in Env Cmd Entrypoint User WorkingDir; do
  [[ "$(inspect "{{json .Config.$field}}" "$old_id")" == "$(docker image inspect --format "{{json .Config.$field}}" "$old_image")" ]] || { echo 'Custom runtime config differs: stop'; exit 2; }
done
inspect '{{json .HostConfig.PortBindings}}' "$old_id" | node -e 'const p=JSON.parse(require("fs").readFileSync(0,"utf8")); if(!p||Object.keys(p).length!==1||!Array.isArray(p["8080/tcp"])||p["8080/tcp"].length!==1||p["8080/tcp"][0].HostIp!==""||p["8080/tcp"][0].HostPort!==process.env.DEPLOY_PORT)process.exit(2)'
short=${EXPECTED_REVISION:0:12}
tag="$APP_NAME:$short"
backup="$APP_NAME-rollback-${old_id:0:12}"
smoke="$APP_NAME-smoke-$short"
lock="$APP_NAME-deploy-lock"
if docker inspect --type container "$backup" >/dev/null 2>&1 || docker inspect --type container "$smoke" >/dev/null 2>&1; then echo 'Backup/smoke name already exists: stop'; exit 2; fi
lock_id=$(docker create --name "$lock" --network none "$old_image")
smoke_id=''; new_id=''; phase=0; success=0
cleanup() {
  status=$?; trap - EXIT INT TERM
  if [[ "$success" != 1 && "$phase" -ge 1 ]]; then
    echo 'Restoring previous container'
    if [[ "$phase" -eq 2 ]]; then
      if [[ -z "$new_id" ]]; then
        candidate=$(inspect '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$APP_NAME" 2>/dev/null || true)
        if [[ "$candidate" == "$EXPECTED_REVISION" ]]; then new_id=$(inspect '{{.Id}}' "$APP_NAME"); fi
      fi
      if [[ -n "$new_id" ]]; then docker rm -f "$new_id" || status=1; fi
      docker rename "$old_id" "$APP_NAME" || status=1
    fi
    docker start "$old_id" || status=1
  fi
  if [[ -n "$smoke_id" ]]; then docker rm -f "$smoke_id" || status=1; fi
  docker rm "$lock_id" || status=1
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
health() {
  local id=$1
  for _ in {1..15}; do
    if docker exec "$id" sh -ec 'html=$(wget -qO- http://127.0.0.1:8080/); echo "$html" | grep -q "HA Analyst Tools"; paths=$(printf "%s" "$html" | grep -Eo "/assets/[[:alnum:]_.-]+\.(js|css)" | sort -u); test -n "$paths"; for path in $paths; do wget -qO /dev/null "http://127.0.0.1:8080$path"; done'; then return 0; fi
    sleep 2
  done
  return 1
}
# Current container and rollback image remain intact during build/smoke.
docker build --label "org.opencontainers.image.revision=$EXPECTED_REVISION" -t "$tag" .
smoke_id=$(docker run -d --network none --name "$smoke" "$tag")
health "$smoke_id"
docker rm -f "$smoke_id"; smoke_id=''
if [[ "${PROMOTE:-no}" != yes ]]; then echo "Verified candidate $tag; production unchanged"; success=1; exit 0; fi
# Lock + compare exact immutable container and image again before downtime.
[[ "$(inspect '{{.Id}}' "$APP_NAME")" == "$old_id" && "$(inspect '{{.Image}}' "$old_id")" == "$old_image" && "$(inspect '{{.State.Running}}' "$old_id")" == true ]] || { echo 'Current target changed: stop'; exit 2; }
phase=1
docker stop "$old_id"
docker rename "$old_id" "$backup"
phase=2
new_id=$(docker run -d --restart unless-stopped --name "$APP_NAME" -p "$DEPLOY_PORT:8080" "$tag")
health "$new_id"
success=1
echo "Published $tag; preserved previous stopped container $backup and image $old_image. No image cleanup."
