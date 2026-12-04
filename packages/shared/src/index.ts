export { isL10nBlank, L10n, pickL10n } from "./schemas/l10n";
export {
  AnalyticsRefs,
  EVENT_NAMES,
  EVENT_SCHEMA_VERSION,
  EventNameSchema,
  IngestDrop,
  IngestEventsRequest,
  IngestEventsResponse,
  TelemetryEvent,
  eventPropsSchemas,
  isFutureDated,
  makeEvent,
  parseTelemetryEvent,
  type DropReason,
  type EventName,
  type EventPropsFor,
  type ParseTelemetryResult,
} from "./schemas/events";
export type { TelemetryEvent as TelemetryEventData } from "./schemas/events";
export {
  MusicCondition,
  StemRule,
  StemRulePack,
  musicConditionFields,
  musicConditionSchema,
  stemRulePackSchema,
  stemRuleSchema,
  type PackObjMode,
} from "./schemas/music";
export {
  AgeGate,
  DeleteDeviceDataRequest,
  DeleteDeviceDataResponse,
  DevicePlatform,
  ExportArchiveRequest,
  RegisterDeviceRequest,
  RegisterDeviceResponse,
  UiLanguage,
} from "./schemas/device";
export {
  EmbarkMode,
  EmbarkRequest,
  EmbarkResponse,
  EmbarkStep,
  EmbarkTransitLine,
} from "./schemas/embark";
export {
  GrovePack,
  GrovePackDevice,
  GrovePackFragment,
  PreviewManifest,
  PreviewManifestDevice,
  RegionPack,
  RegionPackDevice,
  PackIndexEntry,
} from "./schemas/packs";
export {
  codePointLength,
  CODE_POINT_LENGTH_FIXTURE,
  CODE_POINT_LENGTH_FIXTURE_COUNT,
} from "./text/codePointLength";
export {
  CARD_DESCRIPTION_MAX,
  CARD_ROLE_MAX,
  FIELD_NOTE_MAX,
} from "./chronicles/limits";
export { keyColor } from "./chronicles/keyColor";
export {
  TIES_MAX,
  computeTies,
  type TiesCharacter,
  type TiesFeaturingLink,
} from "./chronicles/ties";
export { DeviceAudioSettings } from "./schemas/settings";
export {
  audioProvenanceSchema,
  type AudioProvenance,
} from "./schemas/provenance";
export {
  assetsToDelete,
  assetsToFetch,
  manifestShas,
  type PackManifest,
} from "./packs/syncDiff";
export {
  AmbienceLayerSnapshot,
  AmbienceProfileSnapshot,
  AmbienceZoneSnapshot,
  CharacterSnapshot,
  FragmentSnapshot,
  GroveSnapshot,
  ImageSnapshot,
  MusicCueSnapshot,
  MusicCueStemSnapshot,
  MusicZoneSnapshot,
  SnapshotSchemas,
  UiCueSnapshot,
  parseSnapshot,
  safeParseSnapshot,
  type SnapshotData,
  type SnapshotEntity,
} from "./schemas/snapshots";
export {
  canonicalJson,
  contentSha256,
  roundCoord,
  roundCoordsDeep,
  sortKeysDeep,
} from "./canonicalJson";

export {
  distanceInsideMeters,
  distanceMeters,
  pointInPolygon,
  toMultiPolygon,
  type GeoJsonArea,
  type GeoJsonMultiPolygon,
  type GeoJsonPolygon,
  type LatLng,
} from "./geo/polygon";

export {
  nearestOpening,
  type OpeningCandidate,
} from "./geo/nearestOpening";

export {
  FAR_PIECE_M,
  GROVE_BUFFER_M,
  farPieces,
  groveShape,
  type GroveShapeFragment,
} from "./geo/groveShape";

export { musicBoundaryHull } from "./geo/musicHull";
// landcoverCellsAt / packToDirectorWorld: @intell/shared/landcover (keeps h3-js off the phone root)

export {
  CROSS_LINK_TIP_M,
  crossGroveLinks,
  crossLinkTip,
  storyWebLinks,
  type CrossGroveFragment,
  type CrossGroveLink,
  type StoryWebFragment,
} from "./story/web";

export {
  completionSatisfiesContingency,
  contingencyRevisionNo,
  type ChangeKind,
  type RevisionChange,
  type RevisionForContingency,
} from "./story/contingency";

export {
  HISTORY_PREFETCH_SOFT_CAP_BYTES,
  collapseEarlierContingencyEpochs,
  droppedHistoryContingencies,
  earlierContingencyNosFromPackFragment,
  historyAssetsForGrove,
  historyBytesTotal,
  historyPinShas,
  historyUnlockedForFragment,
  type GroveHistorySelection,
  type HistoryAssetCandidate,
  type HistoryCompletionLike,
  type HistoryRevisionRef,
} from "./story/history";

export {
  chronicleReplay,
  completedEpoch,
  completedEpochForWindow,
  effectiveRevealedIds,
  heardOlderEpoch,
  isPlayableNow,
  isRevealed,
  isUnlocked,
  markerState,
  memberSatisfied,
  pickVersion,
  revealedFragmentIds,
  revealsToWrite,
  unlockedFragmentIds,
  unlocksToWrite,
  type CompletionRow,
  type ExternalPrerequisite,
  type FragmentInput,
  type MarkerState,
  type PulseKind,
  type RevealRow,
  type UnlockRow,
  type VersionRef,
} from "./story/unlock";

export {
  ACCESSIBLE_RADIUS_M,
  chooseTrigger,
  proximityCandidates,
  queueAfterTrigger,
  scanDecision,
  TWO_FIX_WINDOW_MS,
  type LocationFix,
  type QueuedFragment,
  type TriggerCandidate,
  type TriggerVia,
} from "./story/trigger";

export {
  computedPlayedMs,
  initialSessionState,
  LOCATION_HIGH_WITHIN_M,
  OUTSIDE_END_MS,
  parseSessionState,
  SESSION_MAX_MS,
  SESSION_STATE_VERSION,
  sessionStep,
  storyStateOf,
  type PlayingRef,
  type SessionAnalyticsEffect,
  type SessionEffect,
  type SessionEndReason,
  type SessionEvent,
  type SessionFragmentMeta,
  type SessionState,
  type SessionWorld,
} from "./story/session";

export {
  EVENT_BATCH_MAX,
  EVENT_FLUSH_INTERVAL_MS,
  EVENT_QUEUE_CAP,
  acknowledgeBatch,
  classifyIngestResponse,
  decideFlush,
  emptyEventQueue,
  enqueueEvent,
  nextRetryDelayMs,
  partitionBatchForSend,
  peekBatch,
  type EventQueueState,
  type FlushDecision,
  type IngestHttpResult,
  type QueuedTelemetryEvent,
} from "./analytics/eventQueue";

export {
  currentTimeWindow,
  localMinutesSinceMidnight,
  polarFallbackTimeWindow,
} from "./time/timeWindow";
export type {
  SunReference,
  TimeWindow,
  TimeWindow as DayNight,
} from "./time/timeWindow";

export {
  DEFAULT_TRIGGER_RADIUS_FT,
  DEFAULT_TRIGGER_RADIUS_M,
  FEET_PER_METER,
  FEET_PER_METRE,
  MAX_TRIGGER_RADIUS_FT,
  MAX_TRIGGER_RADIUS_M,
  METERS_PER_FOOT,
  METERS_PER_MILE,
  METRES_PER_MILE,
  MILES_PER_METER,
  MIN_TRIGGER_RADIUS_FT,
  MIN_TRIGGER_RADIUS_M,
  feetToMeters,
  feetToMetres,
  formatFeet,
  metersToFeet,
  metersToMiles,
  metresToFeet,
  metresToMiles,
  milesToMeters,
  milesToMetres,
} from "./units";

export type {
  AudioEngine,
  AudioRoute,
  BufferHandle,
  BusId,
  EngineDiagnostics,
  LoopGroupHandle,
  NowPlayingMeta,
  VoiceHandle,
} from "./audio/AudioEngine";

export {
  dbToGain,
  equalPowerCrossfade,
  gainToDb,
} from "./audio/gain";

export {
  AFTERGLOW_MS,
  BUS_DEFAULT_DB,
  computeDuckingGains,
  computeDuckingLevels,
  DUCK_AMOUNT_DB,
  DUCK_ATTACK_MS,
  DUCK_RELEASE_MS,
  DuckingPolicy,
  SPEAKER_SURROUNDINGS_EXTRA_DB,
} from "./audio/DuckingPolicy";

export {
  DECODE_CACHE_CAP_BYTES,
  DecodedBufferLruAccounting,
  estimateDecodedPcmBytes,
  estimateDecodedPcmBytesAtRate,
} from "./audio/decodeCache";

export { createSeededRng, hashSeed, type SeededRng } from "./audio/seededRng";

export {
  GROVE_MUSIC_EDGE_FADE_M,
  musicConditionMatches,
  selectMusicCue,
  selectMusicCueDeferred,
  stemGainDb,
  stemGainInfo,
  type MusicCueInput,
  type MusicStemInput,
  type MusicStoryState,
  type StoryState,
} from "./audio/music";

export {
  activeProfiles,
  eligibleLayers,
  landcoverClass,
  nextOneShot,
  pickBed,
  scaleGainDb,
  type ActiveProfile,
  type AmbienceLayerInput,
  type AmbienceProfileInput,
  type AmbienceZoneInput,
  type OneShotEvent,
  type OneShotState,
} from "./audio/ambience";

export * from "./audio/soundFeatures";
export {
  depthConditionLatched,
  insideTierBuffersLatched,
} from "./audio/depthBloom";
export { pickResolve } from "./audio/resolve";
export {
  initialThresholdMotifState,
  thresholdMotifStep,
  type ThresholdMotifState,
} from "./audio/thresholdMotif";
export { beaconMix, chooseBeacon } from "./audio/beacon";
export {
  chordProximityP,
  chordGainDbFromP,
  chordMix,
  chordVoiceId,
  chooseChord,
  resolveChordSha,
  type ChordCandidate,
  type ChordTier,
} from "./audio/chord";
export {
  accentAllowed,
  backSkipMs,
  resumePointMs,
  suggestBreathPoints,
} from "./audio/breath";
export {
  barDurationSec,
  barPhase,
  exactBarSampleCount,
  isWholeBarsDurationMs,
  musicLoopPadTargetSamples,
  nextBarBoundarySec,
  WHOLE_BAR_TOLERANCE_MS,
} from "./audio/barClock";
export {
  breathStep,
  initialBreathState,
  type BreathPhase,
  type BreathState,
  type BreathStepInput,
  type BreathStepResult,
} from "./audio/dayNightBreath";
export {
  foundationWobbleAllowed,
  foundationWobbleKick,
  foundationWobblePanCurve,
  shortestTurnDeg,
  type FoundationWobbleKick,
} from "./audio/foundationWobble";
export {
  scheduleSwells,
  swellLiftDb,
  type SwellSegment,
} from "./audio/swellSchedule";
export {
  initialLockedTeaserState,
  localDayKey,
  lockedTeaserStep,
} from "./audio/lockedTeaser";
export {
  initialMixLevelState,
  mixLevelFor,
  shedLayers,
  type MixLevelState,
  type MixSignals,
} from "./audio/mixHealth";
export { allocateVoices } from "./audio/voices";

export {
  HUSH_CUE_DELAY_MS,
  HUSH_CUE_GAIN_DB,
  HUSH_FADE_IN_MS,
  HUSH_FADE_OUT_MS,
  HUSH_HOLD_MAX_S,
  HUSH_HOLD_MIN_S,
  HUSH_TRIGGER_FADE_MS,
  hushStep,
  hushStepMs,
  initialHushState,
  initialHushStateMs,
  type HushPhase,
  type HushState,
  type HushStateMs,
  type HushStep,
  type HushStepMs,
} from "./audio/hush";

export {
  DIRECTOR_HEARTBEAT_SEC,
  directorStep,
  diffMix,
  emptyTargetMix,
  initialDirectorState,
  parseDirectorState,
  serializeDirectorState,
  defaultDirectorSettings,
  emptyStory,
  type DirectorCommand,
  type DirectorFragment,
  type DirectorInput,
  type DirectorMusicCue,
  type DirectorSessionEffect,
  type DirectorSettings,
  type DirectorState,
  type DirectorWorld,
  type PendingAccent,
  type TargetMix,
} from "./audio/director";

export {
  DEFAULT_ONESHOT_SHAS,
  ONESHOT_HORIZON_SEC,
  ONESHOT_LOOKAHEAD_SEC,
  ONESHOT_MAX_PENDING,
  ONESHOT_MEAN_INTERVAL_SEC,
  ONESHOT_STRESS_LOOKAHEAD_SEC,
  ONESHOT_STRESS_MAX_PENDING,
  OneShotWindowScheduler,
  type OneShotPlan,
} from "./audio/oneshotSchedule";

export {
  VoiceLedger,
  type VoiceEntry,
  type VoiceKind,
  type VoiceLedgerStats,
} from "./audio/voiceLedger";
export {
  logicalVoiceId,
  mintVoiceIncarnation,
  nextIncarnationSeq,
  type VoiceIncarnation,
} from "./audio/voiceIncarnation";

export {
  audioFormatOffTarget,
  BITRATE_TARGETS,
  crestFactorDb,
  LOUDNESS_TARGETS,
  loudnessOffTarget,
  measureLoudness,
  type AudioFormatParams,
  type LoudnessAssetKind,
  type LoudnessResult,
} from "./audio/loudness";

export {
  parseM4aAudioParams,
  type M4aAudioParams,
} from "./audio/container";

export { Constants, type Database } from "./db";

export {
  scrubBreadcrumb,
  scrubEvent,
  scrubString,
  scrubValue,
} from "./privacy/scrub";
