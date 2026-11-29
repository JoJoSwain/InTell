/**
 * R2b: permission is never requested from LocationService; stale fixes drop.
 */
import * as Location from "expo-location";
import {
  clearAudioBreadcrumbs,
  getAudioBreadcrumbs,
} from "../audio/session/audioBreadcrumbs";
import { LocationService } from "./LocationService";

describe("LocationService R2b", () => {
  beforeEach(() => {
    clearAudioBreadcrumbs();
    jest.clearAllMocks();
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: "granted",
      expires: "never",
    } as never);
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({
      granted: true,
      canAskAgain: true,
      status: "granted",
      expires: "never",
    } as never);
  });

  it("first launch with permission undetermined makes no permission request", async () => {
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: true,
      status: "undetermined",
      expires: "never",
    } as never);

    const service = new LocationService();
    await service.setMode("foreground");

    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.watchPositionAsync).not.toHaveBeenCalled();
  });

  it("a 60-second-old fix never reaches the listener", () => {
    const service = new LocationService();
    const received: number[] = [];
    service.setFixListener((fix) => {
      received.push(fix.at);
    });

    const now = Date.now();
    service.emitFixForTest({
      at: now - 60_000,
      lat: 40.96,
      lng: -111.93,
      accuracyM: 5,
    });
    expect(received).toEqual([]);
    expect(getAudioBreadcrumbs().map((c) => c.message)).toContain("fix stale");

    service.emitFixForTest({
      at: now - 1_000,
      lat: 40.96,
      lng: -111.93,
      accuracyM: 5,
    });
    expect(received).toEqual([now - 1_000]);
  });
});
