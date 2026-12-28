#!/usr/bin/env bash
set -euo pipefail
npm run build
case "$1" in
  2019) tag=2019-CU28-ubuntu-20.04 ;;
  2022) tag=2022-CU16-ubuntu-22.04 ;;
  *) exit 2 ;;
esac
export MSSQL_SA_PASSWORD="Z7!$(openssl rand -hex 24)"
docker run --name schemadiff-test --detach -e ACCEPT_EULA=Y -e MSSQL_PID=Developer -e MSSQL_SA_PASSWORD "mcr.microsoft.com/mssql/server:$tag"
trap 'docker rm -f schemadiff-test' EXIT
for i in {1..60}; do
  if docker exec schemadiff-test /bin/bash -c 'export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"; /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -Q "SELECT @@VERSION"'; then
    node tests/integration/run.js "$1" "${2:-all}"
    exit 0
  fi
  sleep 3
done
echo "SQL Server readiness timed out"
exit 1
