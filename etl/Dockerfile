FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      curl ca-certificates postgresql-client \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /etl
RUN pip install --no-cache-dir nycdb==0.4.1 pyyaml
COPY . /etl
RUN mkdir -p /etl/.venv/bin && ln -sf "$(command -v nycdb)" /etl/.venv/bin/nycdb \
 && ln -sf "$(command -v python)" /etl/.venv/bin/python
CMD ["./bootstrap.sh"]
