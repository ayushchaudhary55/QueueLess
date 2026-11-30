-- Add product data without rewriting any existing account, queue, ticket, or event.
begin;
CREATE TABLE ql_customer_profiles (
	account_id VARCHAR NOT NULL,
	details JSON NOT NULL,
	PRIMARY KEY (account_id),
	FOREIGN KEY(account_id) REFERENCES ql_accounts (id)
);
alter table ql_customer_profiles enable row level security;
revoke all on table ql_customer_profiles from public, anon, authenticated;
CREATE TABLE ql_business_profiles (
	location_id VARCHAR NOT NULL,
	state VARCHAR NOT NULL,
	city VARCHAR NOT NULL,
	public BOOLEAN NOT NULL,
	details JSON NOT NULL,
	PRIMARY KEY (location_id),
	FOREIGN KEY(location_id) REFERENCES ql_locations (id)
);
CREATE INDEX ix_ql_business_profiles_city ON ql_business_profiles (city);
CREATE INDEX ix_ql_business_profiles_public ON ql_business_profiles (public);
CREATE INDEX ix_ql_business_profiles_state ON ql_business_profiles (state);
alter table ql_business_profiles enable row level security;
revoke all on table ql_business_profiles from public, anon, authenticated;
CREATE TABLE ql_service_profiles (
	service_id VARCHAR NOT NULL,
	description VARCHAR NOT NULL,
	capacity INTEGER NOT NULL,
	PRIMARY KEY (service_id),
	FOREIGN KEY(service_id) REFERENCES ql_services (id)
);
alter table ql_service_profiles enable row level security;
revoke all on table ql_service_profiles from public, anon, authenticated;
CREATE TABLE ql_daily_counters (
	queue_id VARCHAR NOT NULL,
	day VARCHAR NOT NULL,
	next_number INTEGER NOT NULL,
	PRIMARY KEY (queue_id, day),
	FOREIGN KEY(queue_id) REFERENCES ql_queues (id)
);
alter table ql_daily_counters enable row level security;
revoke all on table ql_daily_counters from public, anon, authenticated;
CREATE TABLE ql_deliveries (
	ticket_id VARCHAR NOT NULL,
	event VARCHAR NOT NULL,
	channel VARCHAR NOT NULL,
	status VARCHAR NOT NULL,
	payload JSON NOT NULL,
	attempts INTEGER NOT NULL,
	next_attempt INTEGER NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (ticket_id, event, channel),
	FOREIGN KEY(ticket_id) REFERENCES ql_tickets (id)
);
CREATE INDEX ix_ql_deliveries_status ON ql_deliveries (status);
alter table ql_deliveries enable row level security;
revoke all on table ql_deliveries from public, anon, authenticated;
CREATE TABLE ql_ticket_numbers (
	ticket_id VARCHAR NOT NULL,
	queue_id VARCHAR NOT NULL,
	day VARCHAR NOT NULL,
	number INTEGER NOT NULL,
	PRIMARY KEY (ticket_id),
	UNIQUE (queue_id, day, number),
	FOREIGN KEY(ticket_id) REFERENCES ql_tickets (id),
	FOREIGN KEY(queue_id) REFERENCES ql_queues (id)
);
alter table ql_ticket_numbers enable row level security;
revoke all on table ql_ticket_numbers from public, anon, authenticated;
CREATE TABLE ql_tracking_links (
	digest VARCHAR NOT NULL,
	ticket_id VARCHAR NOT NULL,
	expires_at INTEGER NOT NULL,
	PRIMARY KEY (digest),
	FOREIGN KEY(ticket_id) REFERENCES ql_tickets (id)
);
CREATE INDEX ix_ql_tracking_links_ticket_id ON ql_tracking_links (ticket_id);
alter table ql_tracking_links enable row level security;
revoke all on table ql_tracking_links from public, anon, authenticated;
alter table ql_service_profiles add constraint ql_service_capacity check (capacity between 1 and 500);
alter table ql_daily_counters add constraint ql_daily_number_positive check (next_number > 0);
alter table ql_ticket_numbers add constraint ql_display_number_positive check (number > 0);
CREATE TABLE ql_onboarding_pending (
	account_id VARCHAR NOT NULL,
	PRIMARY KEY (account_id),
	FOREIGN KEY(account_id) REFERENCES ql_accounts (id)
);
alter table ql_onboarding_pending enable row level security;
revoke all on table ql_onboarding_pending from public, anon, authenticated;
commit;
