// Everything a step can say, by placeholder. Each <placeholder> of a step has a file of the same name
// here, and the same key in steps.json:
//
//   <target>     target.js     TARGETS, SEEABLE_TARGETS: KindWithText, KindAtPosition, AnyWithText, AnyOfKind
//   <location>   location.js   LOCATIONS, TABLE_LOCATIONS: InScope, AtArea, InRowAt, InRowContaining
//   <kind>       kind.js       KIND_ROLES, TEXT_KINDS, POPUP_KINDS, ROW_KINDS, INPUT_KINDS, INPUT_ROLES,
//                              TYPEABLE_SELECTOR, ROLE_KINDS
//   <area>       area.js       PAGE_AREAS, POPUP_AREAS, SPECIAL_AREAS, AREA_ALIASES, REGION_ROLES, OPEN_POPUPS, OPENED
//   <state>      state.js      STATES, ARIA_STATES, VALUE_STATES, INPUT_STATES
//
// kind.js, area.js and state.js are data only; `extend` adds kinds and areas.

export * from "./target.js";
export * from "./location.js";
export * from "./kind.js";
export * from "./area.js";
export * from "./state.js";
