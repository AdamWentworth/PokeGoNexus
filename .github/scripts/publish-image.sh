#!/usr/bin/env bash
set -euo pipefail

image="${IMAGE_REPO}:sha-${GITHUB_SHA}"
docker tag "${1}:ci-${GITHUB_SHA}" "$image"
docker push "$image"

# Builds can reach the per-service queue out of order. Check the branch inside the lock.
if [[ "$GITHUB_REF" != "refs/heads/${DEFAULT_BRANCH}" ]]; then
  echo "Skipping latest outside the default branch."
  exit 0
fi

head=$(git ls-remote --exit-code origin "$GITHUB_REF")
if [[ "${head%%[[:space:]]*}" != "$GITHUB_SHA" ]]; then
  echo "Skipping latest because the default branch has moved."
  exit 0
fi

docker tag "$image" "${IMAGE_REPO}:latest"
docker push "${IMAGE_REPO}:latest"
