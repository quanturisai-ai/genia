#!/bin/bash
set -e

CONTAINER_NAME="genia"
IMAGE_NAME="genia"
PORT=8443

echo "=== 1. Atualizando repositório (git pull) ==="
git pull origin main

echo "=== 2. Parando e removendo container antigo ==="
if podman ps -a --format "{{.Names}}" | grep -Eq "^${CONTAINER_NAME}$"; then
    echo "Parando container existente..."
    podman stop ${CONTAINER_NAME}
    echo "Removendo container existente..."
    podman rm ${CONTAINER_NAME}
fi

echo "=== 3. Construindo nova imagem Podman ==="
podman build --network host -t ${IMAGE_NAME} .

echo "=== 4. Iniciando novo container ==="
# Montando volumes locais para persistir banco de dados (data) e logs
mkdir -p /var/lib/${CONTAINER_NAME}/data /var/lib/${CONTAINER_NAME}/logs
podman run -d \
  --name ${CONTAINER_NAME} \
  --network host \
  -v /var/lib/${CONTAINER_NAME}/data:/app/data:Z \
  -v /var/lib/${CONTAINER_NAME}/logs:/app/logs:Z \
  -v /var/lib/${CONTAINER_NAME}/.env:/app/.env:Z \
  --restart always \
  ${IMAGE_NAME}

echo "=== 5. Verificando status ==="
podman ps | grep ${CONTAINER_NAME}

echo "Deploy concluído com sucesso!"
echo "Acesse em: https://pxl0hsp0h001.intranet.bb.com.br/genia ou https://pxl0hsp0h001:8443/genia"
