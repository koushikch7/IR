# Stage 1: build runtime Python environment
FROM python:3.12-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libusb-1.0-0-dev git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY requirements.txt .
RUN pip wheel --wheel-dir=/wheels -r requirements.txt

# Optional upstream-safe clone of deadboy18/Ocrustar-USB-IR at build time
# Set --build-arg FETCH_UPSTREAM_DRIVER=true when building on Proxmox with internet
ARG FETCH_UPSTREAM_DRIVER=false
RUN mkdir -p /build/vendor && \
    if [ "$FETCH_UPSTREAM_DRIVER" = "true" ]; then \
      git clone --depth 1 https://github.com/deadboy18/Ocrustar-USB-IR.git /build/vendor/ocrustar_usb_ir; \
    else \
      touch /build/vendor/.gitkeep; \
    fi

# Stage 2: hardened minimal non-root runtime
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app:/app/vendor/ocrustar_usb_ir

RUN apt-get update && apt-get install -y --no-install-recommends \
    libusb-1.0-0 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 appuser \
    && useradd --uid 10001 --gid 10001 --create-home --shell /usr/sbin/nologin appuser

WORKDIR /app
COPY --from=builder /wheels /wheels
COPY requirements.txt .
RUN pip install --no-cache-dir --no-index --find-links=/wheels -r requirements.txt && rm -rf /wheels

COPY --chown=10001:10001 config/ /app/config/
COPY --chown=10001:10001 app/ /app/app/
COPY --from=builder --chown=10001:10001 /build/vendor/ /app/vendor/

RUN mkdir -p /data && chown 10001:10001 /data

USER 10001:10001
EXPOSE 8080

HEALTHCHECK --interval=20s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/readyz', timeout=3)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080", "--proxy-headers"]
