FROM python:3.11-slim-bookworm
WORKDIR /app
RUN pip install --no-cache-dir paho-mqtt==2.1.0 && mkdir /data && chown 10001:10001 /data
COPY server.py collector.py metadata.py mqtt.py maintenance.py operations.py visual_data.py ./
COPY static ./static
USER 10001:10001
EXPOSE 8090
CMD ["python", "-u", "server.py"]

