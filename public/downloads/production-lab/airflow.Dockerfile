# Airflow with the libraries the roadmap's DAGs use. Most are in the base image already; the constraints file keeps
# every version at the one this Airflow release was tested with.
FROM apache/airflow:3.4.1
RUN pip install --no-cache-dir \
    --constraint "https://raw.githubusercontent.com/apache/airflow/constraints-3.4.1/constraints-3.13.txt" \
    apache-airflow==3.4.1 clickhouse-connect pyarrow pytest
