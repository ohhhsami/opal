import { Icon } from "@egg/blocks";
import { placeNames, places, type PersonalPlace, type WorkspaceSummary } from "@egg/schema";
import { destination, pin, usePersonal } from "./store.ts";

export function suggestedViews(s: WorkspaceSummary) {
  return places.filter(place => !s.pins.includes(place) && !s.declinedViews?.includes(place) &&
    (s.rows.some(row => row.kind === place) || (place === "folders" && (s.hasDesktop || s.folders.length > 0)) ||
      (place === "curios" && !!s.interests?.length)));
}

export function ViewOffer({ place, conversation = false }: { place: PersonalPlace; conversation?: boolean }) {
  const s = usePersonal();
  const name = placeNames[place];
  if (!s.workspace) return null;
  if (s.pins.includes(place) || s.declinedViews?.includes(place)) {
    return conversation ? <button type="button" className="egg-button" onClick={() => destination(place)}>Open {name}</button> : null;
  }
  return <div className="pw-view-offer" role="group" aria-label={`Add ${name} to your rail?`}>
    <span>Add {name} to your rail?</span>
    <div>
      <button type="button" className="egg-button" onClick={() => pin(place, true)}><Icon name="plus" size={14} />Add {name}</button>
      <button type="button" className="egg-button" onClick={() => pin(place, false)}>Not now</button>
    </div>
  </div>;
}
