import * as Location from "expo-location";
import { requestLocationPermission } from "./requestLocationPermission";

test("maps granted / denied from the system prompt", async () => {
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
    granted: true,
    canAskAgain: true,
  } as Awaited<ReturnType<typeof Location.requestForegroundPermissionsAsync>>);
  expect(await requestLocationPermission()).toBe("granted");

  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
    granted: false,
    canAskAgain: true,
  } as Awaited<ReturnType<typeof Location.requestForegroundPermissionsAsync>>);
  expect(await requestLocationPermission()).toBe("denied");
});
