FROM python:3.11-slim-bookworm
WORKDIR /app
RUN pip install --no-cache-dir paho-mqtt==2.1.0 && mkdir /data && chown 10001:10001 /data
COPY server.py collector.py metadata.py mqtt.py maintenance.py operations.py visual_data.py collection.py command_summary.py intelligence.py aircraft_countries.py receiver_sources.py station_config.py flight_routes.py internet_sources.py identification.py ./
COPY static ./static
RUN chmod -R a+rX /app
USER 10001:10001
RUN umask 077 && python -c "import os; assert os.getuid() == 10001; import server; assert (server.STATIC / 'index.html').is_file()"
EXPOSE 8090
CMD ["python", "-u", "server.py"]

