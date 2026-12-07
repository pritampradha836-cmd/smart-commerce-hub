import type { ChangeEvent } from "react";

import { Label } from "@/components/ui/label";
import type { CommerceDelivery } from "@/lib/shared/kliv-commerce.js";

import { PICKUP, countryName, destinationChoices } from "@/lib/delivery";

/**
 * Where the order goes: one of the countries the store's rate card delivers to, or pickup when the
 * store offers it. Asked in the cart because the hosted payment page accepts only the country the
 * checkout was created for.
 */
export default function DeliverTo({
  delivery,
  destination,
  onChoose,
}: {
  delivery: CommerceDelivery;
  destination: string | null;
  onChoose: (next: string) => void;
}) {
  const countries = destinationChoices(delivery)
    .filter((choice) => choice !== PICKUP)
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const pickup = delivery.pickup_available ? delivery.pickup : undefined;

  return (
    <div className="mt-6">
      <Label className="block text-sm text-foreground" htmlFor="deliver-to">
        Deliver to
      </Label>
      <select
        className="mt-2 block h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        id="deliver-to"
        onChange={(event: ChangeEvent<HTMLSelectElement>) => onChoose(event.target.value)}
        value={destination ?? ""}
      >
        {destination === null && (
          <option disabled value="">
            Choose a country
          </option>
        )}
        {countries.map((country) => (
          <option key={country.code} value={country.code}>
            {country.name}
          </option>
        ))}
        {pickup && <option value={PICKUP}>{pickup.label}</option>}
      </select>
      {destination === PICKUP && pickup && (
        <p className="mt-2 text-sm text-muted-foreground">Collect from {pickup.address}</p>
      )}
    </div>
  );
}
