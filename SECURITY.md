# Security / Bezpieczeństwo

Self-hosted hobby software for trusted LAN or SSH tunnel. Default bind 127.0.0.1. Do not expose publicly: read APIs include history and station data, and there is no built-in TLS or multi-user access control. Use authenticated TLS reverse proxy or SSH and firewall if remote access is needed. Station key protects writes; do not share it. Change it if exposed. Keep Docker access restricted.

For vulnerabilities use GitHub's private vulnerability reporting **if enabled**; otherwise contact the maintainer privately through a confirmed channel (ask for one without revealing details publicly). Include version, impact and minimal synthetic reproduction. Never post a real key, receiver URL, station location, databases or recordings. Do not test against other users' stations. No guaranteed response time or SLA; RC1 is not a supported stable release.

Wrażliwości zgłaszaj prywatnie, nie na publicznym Issues. Ogranicz dostęp do zaufanych użytkowników. Nie publikuj portu ani historii. Przed aktualizacją wykonaj kopię.
