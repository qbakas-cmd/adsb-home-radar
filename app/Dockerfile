FROM python:3.11-slim-bookworm
WORKDIR /app
COPY server.py .
RUN mkdir /data && chown 10001:10001 /data
USER 10001:10001
EXPOSE 8090
CMD ["python","-u","server.py"]
