FROM python:3.11-alpine@sha256:66efe2080936ef8bc36355278e0df15159d1287a020af34176d0079e9b8d4586
ENV PYTHONDONTWRITEBYTECODE=1
RUN apk upgrade --no-cache
WORKDIR /app
RUN echo 'paho-mqtt==2.1.0 --hash=sha256:6db9ba9b34ed5bc6b6e3812718c7e06e2fd7444540df2455d2c51bd58808feee' > /tmp/requirements.txt \
    && python -m pip install --disable-pip-version-check --no-cache-dir --require-hashes --only-binary=:all: -r /tmp/requirements.txt \
    && python -m pip check \
    && python -m pip uninstall -y setuptools wheel packaging pip \
    && rm /tmp/requirements.txt \
    && mkdir /data && chown 10001:10001 /data
COPY audio_manager.py server.py collector.py metadata.py mqtt.py maintenance.py operations.py visual_data.py collection.py command_summary.py intelligence.py aircraft_countries.py receiver_sources.py station_config.py flight_routes.py internet_sources.py identification.py ./
COPY static ./static
RUN chmod -R a+rX /app
USER 10001:10001
RUN umask 077 && python -c "import os; assert os.getuid() == 10001; import server, paho.mqtt.client; from zoneinfo import ZoneInfo; ZoneInfo('Europe/Warsaw'); assert (server.STATIC / 'index.html').is_file()"
EXPOSE 8090
CMD ["python", "-u", "server.py"]

