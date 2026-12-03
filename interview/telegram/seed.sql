CREATE SCHEMA IF NOT EXISTS interview_sql;

SET search_path = interview_sql, public;

create table icc_world_cup
(
Team_1 Varchar(20),
Team_2 Varchar(20),
Winner Varchar(20)
);
INSERT INTO icc_world_cup values('India','SL','India');
INSERT INTO icc_world_cup values('SL','Aus','Aus');
INSERT INTO icc_world_cup values('SA','Eng','Eng');
INSERT INTO icc_world_cup values('Eng','NZ','NZ');
INSERT INTO icc_world_cup values('Aus','India','India');

select * from icc_world_cup;

create table emp(emp_id int,emp_name varchar(10),salary int ,manager_id int);

insert into emp values(1,'Ankit',10000,4);
insert into emp values(2,'Mohit',15000,5);
insert into emp values(3,'Vikas',10000,4);
insert into emp values(4,'Rohit',5000,2);
insert into emp values(5,'Mudit',12000,6);
insert into emp values(6,'Agam',12000,2);
insert into emp values(7,'Sanjay',9000,2);
insert into emp values(8,'Ashish',5000,2);

select * from emp;

create table customer_orders (
order_id integer,
customer_id integer,
order_date date,
order_amount integer
);

insert into customer_orders values(1,100,cast('2022-01-01' as date),2000),(2,200,cast('2022-01-01' as date),2500),(3,300,cast('2022-01-01' as date),2100)
,(4,100,cast('2022-01-02' as date),2000),(5,400,cast('2022-01-02' as date),2200),(6,500,cast('2022-01-02' as date),2700)
,(7,100,cast('2022-01-03' as date),3000),(8,400,cast('2022-01-03' as date),1000),(9,600,cast('2022-01-03' as date),3000);


select * from customer_orders;

create table entries ( 
name varchar(20),
address varchar(20),
email varchar(20),
floor int,
resources varchar(10));

insert into entries 
values ('A','Bangalore','A@gmail.com',1,'CPU'),('A','Bangalore','A1@gmail.com',1,'CPU'),('A','Bangalore','A2@gmail.com',2,'DESKTOP')
,('B','Bangalore','B@gmail.com',2,'DESKTOP'),('B','Bangalore','B1@gmail.com',2,'DESKTOP'),('B','Bangalore','B2@gmail.com',1,'MONITOR');

select * from entries;

CREATE SCHEMA IF NOT EXISTS interview_bi;

SET search_path = interview_bi, public;

CREATE TABLE card_transactions ("transaction_timestamp" timestamp, "transaction_amount" numeric, "customer_id" text, "transaction_code" text, "status" text);

COPY card_transactions FROM '/seed/telegram/card_transactions.csv' WITH (FORMAT csv, HEADER true);

CREATE TABLE card_info ("customer_id" text, "card_order_timestamp" timestamp, "card_delivery_timestamp" timestamp);

COPY card_info FROM '/seed/telegram/card_info.csv' WITH (FORMAT csv, HEADER true);

CREATE TABLE loans ("loan__id" text, "customer_id" text, "request_date" date, "requested_amount" numeric, "disburse_date" date, "disburse_amount" numeric);

COPY loans FROM '/seed/telegram/loans.csv' WITH (FORMAT csv, HEADER true);

CREATE TABLE currency ("ccy" text, "rate" numeric, "date" date);

COPY currency FROM '/seed/telegram/currency.csv' WITH (FORMAT csv, HEADER true);

CREATE TABLE customers ("customer_id" text, "birth_date" date, "birth_country" text, "sex" text);

COPY customers FROM '/seed/telegram/customers.csv' WITH (FORMAT csv, HEADER true);
