#!/bin/bash

set -e

echo "1. Uruchamianie usługi Docker..."
sudo systemctl start docker

echo "2. Budowanie i uruchamianie kontenerów..."
sudo docker compose up -d --build

echo "Gotowe! Kontenery działają w tle."
