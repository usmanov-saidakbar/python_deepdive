# Spark with the connectors baked in, so a job starts in seconds and works offline.
# The settings are in spark-defaults.conf, which compose.yml mounts: change it and start the job again, no build needed.
# Spark 4.1, not 4.2: Iceberg 1.12 has no runtime for Spark 4.2 yet (checked in December 2026).
FROM apache/spark:4.1.4-python3
USER root
RUN set -e; cd /opt/spark/jars; base=https://repo1.maven.org/maven2; \
    for jar in \
      org/apache/iceberg/iceberg-spark-runtime-4.1_2.13/1.12.0/iceberg-spark-runtime-4.1_2.13-1.12.0.jar \
      org/apache/iceberg/iceberg-aws-bundle/1.12.0/iceberg-aws-bundle-1.12.0.jar \
      org/apache/spark/spark-sql-kafka-0-10_2.13/4.1.4/spark-sql-kafka-0-10_2.13-4.1.4.jar \
      org/apache/spark/spark-token-provider-kafka-0-10_2.13/4.1.4/spark-token-provider-kafka-0-10_2.13-4.1.4.jar \
      org/apache/kafka/kafka-clients/3.9.1/kafka-clients-3.9.1.jar \
      org/apache/commons/commons-pool2/2.12.1/commons-pool2-2.12.1.jar \
      com/clickhouse/spark/clickhouse-spark-runtime-4.1_2.13/0.11.0/clickhouse-spark-runtime-4.1_2.13-0.11.0.jar \
      org/postgresql/postgresql/42.7.15/postgresql-42.7.15.jar; \
    do curl -fsSLO "$base/$jar"; done
RUN mkdir -p /state && chown spark /state
USER spark
