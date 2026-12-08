"""Optional Home Assistant discovery for the receiver and tracked counts."""
import json
import os
import threading
import time

import collector

state = "wyłączony"


def start():
    host = os.environ.get("RADAR_MQTT_HOST")
    if host:
        threading.Thread(target=run, args=(host,), daemon=True).start()


def run(host):
    global state
    try:
        import paho.mqtt.client as mqtt

        device_id = os.environ.get("RADAR_MQTT_ID", "adsb_home_radar")
        if not device_id.replace("_", "").isalnum():
            raise ValueError("Invalid MQTT device ID")
        topic = f"adsb/{device_id}"
        client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=device_id)
        client.max_queued_messages_set(8)
        client.will_set(topic + "/availability", "offline", qos=1, retain=True)
        if os.environ.get("RADAR_MQTT_USER"):
            client.username_pw_set(os.environ["RADAR_MQTT_USER"], os.environ.get("RADAR_MQTT_PASSWORD"))
        tls = os.environ.get("RADAR_MQTT_TLS") == "1"
        if tls:
            client.tls_set()

        def connected(client, userdata, flags, reason, properties):
            global state
            if reason.is_failure:
                state = "odrzucono połączenie"
                return
            state = "połączony"
            client.publish(topic + "/availability", "online", qos=1, retain=True)
            device = {"identifiers": [device_id], "name": "IKAR1090"}
            for component, key, label in [
                ("sensor", "aircraft", "Odebrane samoloty"),
                ("sensor", "positioned", "Samoloty z pozycją"),
                ("binary_sensor", "receiver", "Odbiornik ADS-B"),
            ]:
                config = {"name": label, "unique_id": f"{device_id}_{key}", "device": device,
                          "state_topic": topic + "/state", "availability_topic": topic + "/availability",
                          "value_template": "{{ value_json." + key + " }}"}
                client.publish(f"homeassistant/{component}/{device_id}/{key}/config",
                               json.dumps(config), qos=1, retain=True)

        def disconnected(*args):
            global state
            state = "rozłączony"

        client.on_connect = connected
        client.on_disconnect = disconnected
        client.reconnect_delay_set(2, 60)
        state = "łączenie"
        client.connect_async(host, int(os.environ.get("RADAR_MQTT_PORT") or (8883 if tls else 1883)), 30)
        client.loop_start()
        while True:
            if client.is_connected():
                health = collector.status.copy()
                local=collector.station.get("mode","LOCAL")=="LOCAL"
                payload = {"receiver": "ON" if local and collector.current_feed() and not health["error"] else "OFF",
                           "aircraft": health["aircraft"] if local else None, "positioned": health["positioned"] if local else None}
                client.publish(topic + "/state", json.dumps(payload), retain=True)
            time.sleep(15)
    except (ImportError, OSError, ValueError):
        state = "błąd konfiguracji lub połączenia"

