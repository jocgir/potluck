-- Fake data for the API tests (test/api.test.mjs). No real people.
-- Group "Test": two families, a child, a former member, an in-memory member,
-- a past meal (invited by family), a confidential past meal and an upcoming meal.
INSERT INTO groups (id,name,created,platform_mail) VALUES ('G','Test','2020-01-01T00:00:00.000Z',1);

INSERT INTO members (id,group_id,name,email,is_admin,active,in_memory,created) VALUES
  ('admin','G','Alice Admin','alice@example.test',1,1,0,'2020-01-01T00:00:00.000Z'),
  ('bob','G','Bob Brun','bob@example.test',0,1,0,'2020-01-01T00:00:00.000Z'),
  ('carl','G','Carl Cyr','carl@example.test',0,1,0,'2020-01-01T00:00:00.000Z'),
  ('dina','G','Dina Dion','dina@example.test',0,1,0,'2020-01-01T00:00:00.000Z'),
  ('kid','G','Kim Brun',NULL,0,1,0,'2020-01-01T00:00:00.000Z'),
  ('eve','G','Ève Ennis','eve@example.test',0,1,0,'2020-01-01T00:00:00.000Z'),
  ('former','G','Julie Forget',NULL,0,0,0,'2020-01-01T00:00:00.000Z'),
  ('memory','G','Mona Mémoire',NULL,0,0,1,'2020-01-01T00:00:00.000Z'),
  ('pia','G','Pia Paré','pia@example.test',0,1,0,'2020-01-01T00:00:00.000Z');

INSERT INTO guardians (child_id,parent_id) VALUES ('kid','bob');

-- Family A: Alice, Bob, Kim. Family C: Carl. Dina, Ève and Pia are in no family; Ève and Pia never log in.
INSERT INTO families (id,group_id,name,pos) VALUES ('famA','G','Famille A',0),('famC','G','Famille C',1);
INSERT INTO member_families (member_id,family_id) VALUES ('admin','famA'),('bob','famA'),('kid','famA'),('carl','famC');

INSERT INTO events (id,group_id,title,theme,date,locked,confidential,audience,created) VALUES
  ('past','G','Souper passé','neutre','2021-12-24',1,0,'{"all":false,"families":["famA"],"add":[],"remove":[]}','2020-01-01T00:00:00.000Z'),
  ('secret','G','Souper confidentiel','neutre','2022-06-01',1,1,'{"all":false,"families":[],"add":["admin"],"remove":[]}','2020-01-01T00:00:00.000Z'),
  ('next','G','Souper à venir','neutre','2099-12-24',0,0,'{"all":false,"families":["famA"],"add":[],"remove":[]}','2020-01-01T00:00:00.000Z');

-- Carl brought a dish to the past meal without being on its list (family A).
INSERT INTO dishes (id,group_id,event_id,member_id,real_name,created) VALUES
  ('d1','G','past','carl','Tarte','2021-12-20T00:00:00.000Z');
-- A group created in another app (e.g. Pigeon): no meal yet.
INSERT INTO groups (id,name,created) VALUES ('Z','Sans repas','2026-12-01T00:00:00.000Z');
INSERT INTO members (id,group_id,name,email,is_admin,active,created) VALUES ('zadmin','Z','Alice','alice@example.test',1,1,'2026-12-01T00:00:00.000Z');

-- Group "Liens" (shared accounts): a member tied to an old link-only account (no email, signed in by the session
-- whose token is "legacy-token"), and a member to invite with a personal link.
INSERT INTO groups (id,name,created) VALUES ('L','Liens','2020-01-01T00:00:00.000Z');
INSERT INTO accounts (id,email,created) VALUES ('acc-legacy',NULL,'2020-01-01T00:00:00.000Z');
INSERT INTO sessions (hash,account_id,created,seen) VALUES ('8b7d507cddc8d8950f283613360e85abbfcc4d245494ee90b1e6d1585bd2f37b','acc-legacy','2020-01-01T00:00:00.000Z','2099-01-01T00:00:00.000Z');
INSERT INTO members (id,group_id,name,email,account_id,is_admin,active,created) VALUES
  ('ladmin','L','Lou Admin','lou@example.test',NULL,1,1,'2020-01-01T00:00:00.000Z'),
  ('legacy','L','Léo Lien',NULL,'acc-legacy',0,1,'2020-01-01T00:00:00.000Z'),
  ('newbie','L','Nora Neuve',NULL,NULL,0,1,'2020-01-01T00:00:00.000Z');
INSERT INTO events (id,group_id,title,theme,date,locked,confidential,audience,created) VALUES
  ('lmeal','L','Souper des liens','neutre','2099-06-01',0,0,NULL,'2020-01-01T00:00:00.000Z');
