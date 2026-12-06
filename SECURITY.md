# Security policy

## Data handling

All translation requests go to the Ollama host you configure (`OLLAMA_HOST`, default `http://127.0.0.1:11434`). The toolkit makes no other network calls and collects no telemetry.

If you point `OLLAMA_HOST` at a remote machine, your text travels to that machine. Use a private network or a TLS-terminating proxy.

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on this repository (Security tab, "Report a vulnerability"). You should get a reply within 7 days.
