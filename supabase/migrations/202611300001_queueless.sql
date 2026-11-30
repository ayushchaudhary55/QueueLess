begin;
CREATE TABLE ql_accounts (
	id VARCHAR NOT NULL,
	role VARCHAR NOT NULL,
	name VARCHAR NOT NULL,
	PRIMARY KEY (id)
);
alter table ql_accounts enable row level security;
revoke all on table ql_accounts from public, anon, authenticated;
CREATE TABLE ql_locations (
	id VARCHAR NOT NULL,
	owner_id VARCHAR NOT NULL,
	name VARCHAR NOT NULL,
	address VARCHAR NOT NULL,
	category VARCHAR NOT NULL,
	is_open BOOLEAN NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(owner_id) REFERENCES ql_accounts (id)
);
CREATE INDEX ix_ql_locations_owner_id ON ql_locations (owner_id);
alter table ql_locations enable row level security;
revoke all on table ql_locations from public, anon, authenticated;
CREATE TABLE ql_services (
	id VARCHAR NOT NULL,
	location_id VARCHAR NOT NULL,
	name VARCHAR NOT NULL,
	minutes INTEGER NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (location_id, name),
	FOREIGN KEY(location_id) REFERENCES ql_locations (id)
);
CREATE INDEX ix_ql_services_location_id ON ql_services (location_id);
alter table ql_services enable row level security;
revoke all on table ql_services from public, anon, authenticated;
CREATE TABLE ql_queues (
	id VARCHAR NOT NULL,
	service_id VARCHAR NOT NULL,
	code VARCHAR NOT NULL,
	is_open BOOLEAN NOT NULL,
	next_number INTEGER NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (service_id),
	FOREIGN KEY(service_id) REFERENCES ql_services (id),
	UNIQUE (code)
);
alter table ql_queues enable row level security;
revoke all on table ql_queues from public, anon, authenticated;
CREATE TABLE ql_tickets (
	id VARCHAR NOT NULL,
	queue_id VARCHAR NOT NULL,
	customer_id VARCHAR NOT NULL,
	number INTEGER NOT NULL,
	status VARCHAR NOT NULL,
	joined_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	called_at INTEGER,
	expires_at INTEGER NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (queue_id, number),
	FOREIGN KEY(queue_id) REFERENCES ql_queues (id),
	FOREIGN KEY(customer_id) REFERENCES ql_accounts (id)
);
CREATE INDEX ix_ql_tickets_customer_id ON ql_tickets (customer_id);
CREATE INDEX ix_ql_tickets_queue_id ON ql_tickets (queue_id);
CREATE UNIQUE INDEX ql_one_active ON ql_tickets (queue_id, customer_id) WHERE status IN ('waiting', 'called', 'skipped');
CREATE UNIQUE INDEX ql_one_called ON ql_tickets (queue_id) WHERE status = 'called';
alter table ql_tickets enable row level security;
revoke all on table ql_tickets from public, anon, authenticated;
CREATE TABLE ql_events (
	id SERIAL NOT NULL,
	ticket_id VARCHAR NOT NULL,
	status VARCHAR NOT NULL,
	occurred_at INTEGER NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(ticket_id) REFERENCES ql_tickets (id)
);
CREATE INDEX ix_ql_events_ticket_id ON ql_events (ticket_id);
alter table ql_events enable row level security;
revoke all on table ql_events from public, anon, authenticated;
alter table ql_accounts add constraint ql_role check (role in ('customer', 'business'));
alter table ql_services add constraint ql_service_minutes check (minutes between 1 and 120);
alter table ql_queues add constraint ql_next_number check (next_number > 0);
alter table ql_tickets add constraint ql_ticket_number check (number > 0);
alter table ql_tickets add constraint ql_ticket_status
  check (status in ('waiting', 'called', 'skipped', 'served', 'cancelled', 'expired'));
alter table ql_events add constraint ql_event_status
  check (status in ('waiting', 'called', 'skipped', 'served', 'cancelled', 'expired'));
revoke all on sequence ql_events_id_seq from public, anon, authenticated;
commit;
