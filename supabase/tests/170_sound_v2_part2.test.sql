-- SOUND-V2 Part 2: locked cue, whole bars helper, retired resolve codes

begin;
select plan(6);

select has_column('public', 'groves', 'music_key', 'groves.music_key exists');
select has_column(
  'public',
  'revision_versions',
  'chord_asset_id',
  'revision_versions.chord_asset_id exists'
);
select has_column(
  'public',
  'audio_assets',
  'provenance',
  'audio_assets.provenance exists'
);
select has_column(
  'public',
  'ambience_layers',
  'pan_mode',
  'ambience_layers.pan_mode exists'
);

select ok(
  public.fn_duration_is_whole_bars(8000, 60, 4, 20),
  '8 s at 60 BPM 4/4 is exactly 2 bars'
);

select ok(
  not public.fn_duration_is_whole_bars(8100, 60, 4, 20),
  '8.1 s at 60 BPM is outside 20 ms tolerance'
);

select * from finish();
rollback;
