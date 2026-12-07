import { Badge } from "@/components/ui/badge";
import type { SignedInDeviceType, SignedInSession } from "@/lib/shared/kliv-auth.js";
import { countryName, lastActiveLabel } from "@/lib/signedInDevices";
import { Loader2, Monitor, MonitorSmartphone, Smartphone, Tablet, type LucideIcon } from "lucide-react";

const DEVICE_ICONS: Record<SignedInDeviceType, LucideIcon> = {
  desktop: Monitor,
  phone: Smartphone,
  tablet: Tablet,
  unknown: MonitorSmartphone,
};

/** The member's live sessions, most recently active first, as listSessions() returns them. */
export function SignedInDevices({ sessions, failed }: { sessions: SignedInSession[] | null; failed: boolean }) {
  if (failed) {
    return <p className="text-sm text-muted-foreground">Could not load signed-in devices.</p>;
  }
  if (sessions === null) {
    return <Loader2 className="h-5 w-5 animate-spin text-primary" aria-label="Loading signed-in devices" />;
  }
  return (
    <ul aria-label="Signed-in devices" className="space-y-3">
      {sessions.map((session, index) => {
        const DeviceIcon = DEVICE_ICONS[session.deviceType];
        return (
          <li key={index} className="flex items-center gap-3 rounded-lg border bg-card p-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-primary">
              <DeviceIcon size={16} aria-hidden="true" data-device-type={session.deviceType} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-medium">
                {session.device}
                {session.current && <Badge variant="outline">This device</Badge>}
              </div>
              <div className="text-sm text-muted-foreground">
                {countryName(session.country)} · Last active {lastActiveLabel(session.lastActiveOn)}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
