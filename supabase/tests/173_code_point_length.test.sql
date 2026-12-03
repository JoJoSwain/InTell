-- ADR 0011 / DATA_MODEL: limits count Unicode code points;
-- Postgres char_length and JS [...s].length agree.
-- Fixture must match packages/shared CODE_POINT_LENGTH_FIXTURE ("José 🌿" → 6).
begin;
select plan(1);

select is(
  char_length('José 🌿'),
  6,
  'char_length matches JS code-point count for accented name + emoji (José 🌿)'
);

select * from finish();
rollback;
