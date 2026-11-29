/**
 * Sole call site for the foreground location permission ask (R2b / M5d).
 * HomeScreen and first-run both go through LocationExplainer → here.
 */
import * as Location from "expo-location";

export type LocationPermissionResult = "granted" | "denied";

export async function requestLocationPermission(): Promise<LocationPermissionResult> {
  const result = await Location.requestForegroundPermissionsAsync();
  return result.granted ? "granted" : "denied";
}
