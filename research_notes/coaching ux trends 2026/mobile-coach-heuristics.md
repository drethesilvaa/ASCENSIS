# Mobile coach dashboard and roster heuristics for 10+ athletes

## Information hierarchy, status, and progressive disclosure

### Takeaway

For a coach roster with more than 10 athletes, the first screen should optimize for fast scanning and triage: athlete identity, the most decision-relevant status/attention cue, and one obvious next action. Secondary metrics and history should be revealed on the athlete detail view or an expandable section rather than competing with the roster.

### Cited Findings

- Material 3 recommends lists for helping people find and act on a specific item, ordering items logically, keeping item content short and scannable, and using a consistent format for icons, text, and actions. Its current list guidance also standardizes common row heights at 56dp, 72dp, or 88dp depending on content. — [Material 3 Lists](https://m3.material.io/components/lists/overview)
- Nielsen Norman Group describes progressive disclosure as showing common/primary information first and deferring advanced or secondary information to a subsidiary screen; its mobile examples use a simple overview followed by progressively more detailed views. — [NN/g: Progressive Disclosure](https://www.nngroup.com/videos/progressive-disclosure/?lm=keep-it-simple-ux-slogan-2&pt=youtubevideo); [NN/g: Vanguard Mobile App](https://www.nngroup.com/articles/vanguard-mobile-app/)
- Apple advises that color should be used consistently for status and interactivity, but insufficient contrast and color-only distinctions can prevent people from understanding information, especially people with color-vision differences. — [Apple HIG: Color](https://developer.apple.com/design/human-interface-guidelines/color); [Apple accessibility evaluation: Differentiate Without Color Alone](https://developer.apple.com/help/app-store-connect/manage-app-accessibility/differentiate-without-color-alone-evaluation-criteria/)
- Apple’s accessibility guidance recommends auditing interfaces for VoiceOver and other assistive technologies and ensuring that controls and content are appropriately labeled. — [Apple HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

### Inferences

- Use a stable athlete row anatomy: avatar/initials, name, compact secondary context (program or last activity), a status label plus icon/shape, and a trailing action or chevron. Keep high-signal attention states visible in the row; put trends, notes, measurements, and history behind the detail screen.
- Define a small, human-readable status vocabulary such as “Needs review,” “On track,” “No recent check-in,” and “Assignment pending.” Pair each state with text and a non-color cue (icon, shape, or explicit label). Avoid red/green-only status semantics.
- Default sort should reflect coaching work, not merely alphabetical order: attention-needed first, then upcoming/overdue work, with an explicit sort control for name, recent activity, or program. Keep the sort/filter state visible so the roster cannot silently change meaning.

### Gaps

- The sources do not establish a universal “maximum number of rows” for a mobile roster or a domain-specific definition of a coaching attention state. Those thresholds should be validated with coach interviews and task testing.

## Search, filtering, and batch actions

### Takeaway

Search should be immediately available for direct retrieval, while filters should be discoverable, legible, and easy to clear. On mobile, multi-filter changes should generally be staged and applied as a batch, with an explicit result count and an obvious reset path. Batch actions belong in a deliberate selection mode with clear selection count, scope, and confirmation.

### Cited Findings

- Apple recommends placing an inline search field above the list it searches and considering pinning it to the top toolbar when the list scrolls. — [Apple HIG: Search Fields](https://developer.apple.com/design/human-interface-guidelines/search-fields)
- NN/g’s mobile faceted-search research notes that mobile cannot usually show a full set of facets and a useful result set simultaneously; separating filter controls from results can hide the effect of changes, so the interface should communicate result updates clearly and rapidly. — [NN/g: Mobile Faceted Search with a Tray](https://www.nngroup.com/articles/mobile-faceted-search/?lm=mobile-usability-testing&pt=article)
- NN/g recommends an explicit Apply action for mobile filter designs when users may choose several values, partly because repeated mobile page updates increase interaction cost; it also recommends visible feedback while results update. — [NN/g: User Intent Affects Filter Design](https://www.nngroup.com/articles/applying-filters/?trk=article-ssr-frontend-pulse_little-text-block)
- NN/g’s mobile filter example uses large expandable filter rows, readable text, a visible result count, and a Reset filters action. — [NN/g: Mobile Search Filters](https://media.nngroup.com/media/reports/free/Intranet_Design_Annual_2019.pdf#page=425)
- Material 3 describes lists as indexed, scannable structures for finding and acting on items, and its color guidance assigns secondary roles to less prominent controls such as filter chips. — [Material 3 Lists](https://m3.material.io/components/lists/overview); [Material 3 Color Roles](https://m3.material.io/styles/color/the-color-system)
- Apple says contextual menus should expose a small number of frequently used actions relevant to the current view, while destructive or choice-heavy actions should use an action sheet sparingly. — [Apple HIG: Menus](https://developer.apple.com/design/human-interface-guidelines/menus); [Apple HIG: Action Sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets/)

### Inferences

- Put search above the roster and let it match at least athlete name, email/ID, and possibly program/team. Add a filter button with a count badge such as “Filters 2”; do not hide active filters only inside a modal.
- Use a filter sheet with grouped, collapsible sections for status, program/team, assignment, and activity recency. Show “N athletes” and “Clear all”; use Apply for multi-select filters and preserve the user’s selections if they cancel.
- Enter batch mode through a visible “Select” action or long-press as an optional shortcut, not as the only discoverable path. In batch mode, show “N selected,” Select all visible results, Clear selection, and a bottom action bar with only context-valid actions.
- Never apply an action to an ambiguous scope. Label whether the action affects selected athletes, all filtered athletes, or the entire roster; require a confirmation step for assignment changes, removals, or other consequential operations.

### Gaps

- The cited guidance does not prescribe a coach-specific batch-action set or a universal threshold for when to switch from immediate filtering to Apply. Product analytics and usability testing should validate the default behavior.

## Accessible touch targets and React Native implementation implications

### Takeaway

Use platform-sized hit regions, explicit accessibility semantics, and virtualized list primitives. For React Native, treat the roster as a `FlatList`/`SectionList` problem, keep row state in data or an external store, and test VoiceOver/TalkBack behavior for status, selection, and custom actions.

### Cited Findings

- Apple’s current HIG says iOS/iPadOS controls should generally use a 44x44pt default hit region, with a 28x28pt minimum for less important controls, and emphasizes spacing between controls to prevent accidental taps. — [Apple HIG: Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- Apple’s button guidance recommends a hit region of at least 44x44pt and a visible press state. — [Apple HIG: Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- Android accessibility guidance recommends a touch target of at least 48x48dp, even when the visual element is smaller. — [Android Developers: Make apps more accessible](https://developer.android.com/guide/topics/ui/accessibility/apps?hl=en); [Android mobile accessibility foundations](https://developer.android.com/design/ui/mobile/guides/foundations/accessibility)
- WCAG 2.2 Success Criterion 2.5.8 sets a 24x24 CSS-pixel minimum target size for pointer inputs with defined exceptions; native mobile platform guidance is more generous and should be the practical target for this app. — [W3C WCAG 2.2, 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum)
- React Native supports `accessibilityLabel`, `accessibilityRole`, `accessibilityState`, and custom `accessibilityActions`; its documented roles include search, checkbox, alert, progressbar, and grid. — [React Native: Accessibility](https://reactnative.dev/docs/accessibility)
- React Native’s `hitSlop` can expand the touch start area around a small visual control, and `TextInput` supports a search input mode/return key. — [React Native: TouchableWithoutFeedback](https://reactnative.dev/docs/touchablewithoutfeedback); [React Native: TextInput](https://reactnative.dev/docs/textinput)
- React Native says `FlatList` is backed by `VirtualizedList`; virtualization improves memory and performance but unmounts items outside the render window, so item state must live in the data or an external store. `keyExtractor`, `extraData`, `getItemLayout`, and render-window settings affect correctness and responsiveness. — [React Native: FlatList](https://reactnative.dev/docs/flatlist); [React Native: VirtualizedList](https://reactnative.dev/docs/virtualizedlist); [React Native: Optimizing FlatList Configuration](https://reactnative.dev/docs/optimizing-flatlist-configuration)

### Inferences

- Make the entire athlete row a single accessible button/list item for opening details, then expose secondary actions as separate, clearly labeled controls. Avoid placing tightly packed icon buttons in the row; use `hitSlop` only where it will not overlap neighboring targets.
- Announce status and selection in the accessibility label/state, for example: “Maya Silva, needs review, last check-in 3 days ago, selected.” Expose custom actions such as “Select,” “Open athlete,” or “Mark reviewed” where appropriate.
- Prefer fixed or predictably measured row layouts where possible. If row height is stable, `getItemLayout` can improve scrolling and scroll-to-index behavior; use stable athlete IDs in `keyExtractor`, and pass selection/filter state through immutable `data` or `extraData`.
- Test with long names, Dynamic Type/font scaling, right-to-left layout, VoiceOver, TalkBack, keyboard/switch access where applicable, and both light/dark color schemes. A row that is visually concise but truncates the only status text is not acceptable.

### Gaps

- React Native’s core docs describe primitives and tradeoffs, not a prescribed architecture for optimistic bulk mutations or offline assignment queues. Those behaviors require product-specific decisions and integration tests.

## Assignment flows, confirmation, and acceptance criteria

### Takeaway

Assignment is a scoped, consequential workflow: choose the athletes, choose the plan/coach/date or other assignment parameters, review the exact impact, then commit with clear success/failure feedback. A bottom sheet or full-screen modal is suitable for a focused short flow; complex or prolonged flows should have enough room for a full-screen presentation.

### Cited Findings

- Apple describes sheets as scoped tasks closely related to the current context, useful for requesting information or completing a simple task before returning to the parent view. — [Apple HIG: Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)
- Apple recommends Cancel/Done or Back/Done affordances for sheets, an inactive Done action until a multi-step task is complete, and a final confirmation step before dismissal. — [Apple HIG: Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)
- Apple advises alternatives to sheets for complex or prolonged flows and says modality should be used only when it helps people focus on a distinct task or make choices that affect their content/device. — [Apple HIG: Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets); [Apple HIG: Modality](https://developer.apple.com/design/human-interface-guidelines/modality)
- Apple says to use an action sheet for choices related to an intentional action, use it sparingly, and provide Cancel when a choice might destroy data. — [Apple HIG: Action Sheets](https://developer.apple.com/design/human-interface-guidelines/action-sheets/)
- NN/g’s field-work examples use progressive disclosure and guided, step-by-step workflows, presenting only the information needed for the current step and validating intermediate inputs. — [NN/g: Mobile Intranet Design Case Studies](https://www.nngroup.com/articles/mobile-intranet/); [NN/g: The Mobile Experience](https://media.nngroup.com/media/reports/free/Mobile_Intranets_and_Enterprise_Apps.pdf#page=186)

### Inferences

- Recommended flow: (1) enter selection mode and select athletes, (2) tap Assign, (3) choose the assignment target and effective date, (4) review “12 athletes → Strength Block B → starts Monday,” (5) confirm, (6) return to the roster with a summary of successes and exceptions.
- Preserve the selected set while navigating within the flow. If the selection is changed by a filter or search, make the scope explicit and avoid silently replacing the pending selection.
- If some athletes cannot be assigned, show a per-athlete exception reason and offer “Retry eligible,” “Review exceptions,” and “Cancel” rather than reporting a generic failure.
- For a large-screen/tablet React Native layout, use an adaptive list-detail or supporting-pane presentation so the roster and assignment context can coexist; on compact phones, use a full-screen flow when the form or review step becomes crowded. Android’s canonical layout guidance supports list-detail and supporting-pane patterns for larger displays. — [Android Developers: Large-screen UI](https://developer.android.com/guide/topics/large-screens/user-interface?hl=en)

### Acceptance Criteria

1. Roster hierarchy: With 25+ athletes, a coach can identify each athlete’s name, primary status, and next action without opening a detail view; secondary metrics are not required to understand the triage state.
2. Status accessibility: Every status is communicated by text plus at least one non-color cue; contrast remains usable in light and dark themes; VoiceOver/TalkBack announces the athlete identity and status together.
3. Search: Search is visible above the roster, uses the platform search keyboard, matches the documented fields, preserves the current sort/filter context, and provides a clear empty state with a way to clear the query.
4. Filters: The filter UI shows active-filter count, grouped labels, result count, Clear all, Cancel, and Apply; applying multiple filters causes one coherent result update rather than a sequence of disruptive reloads.
5. Selection mode: A coach can select an individual athlete, select all visible filtered results, clear selection, and see an accurate selected count. Selection survives scrolling and virtualization.
6. Batch scope: Every batch action states its scope—selected athletes versus all filtered athletes—and invalid actions are disabled or explained before the user commits.
7. Touch targets: Primary row actions, selection controls, search, filter, and assignment controls provide at least 44x44pt on iOS and 48x48dp on Android; adjacent targets have enough separation to avoid accidental activation.
8. Progressive disclosure: Opening an athlete reveals detail without losing roster position, search, filters, or selection context; back navigation returns the coach to the same roster state.
9. Assignment review: Before commit, the flow shows exact athlete count, assignment name, effective date/time, and any exceptions. The final action is disabled until required inputs are valid and has a clear cancel/back path.
10. Assignment result: After commit, the app provides success/failure feedback, preserves or clearly resets selection according to product policy, and provides a path to inspect exceptions without forcing the coach to rediscover the affected athletes.
11. React Native performance: The roster uses `FlatList`/`SectionList` (not an unbounded `ScrollView`), stable IDs via `keyExtractor`, immutable update signals via `extraData` where needed, and tested render-window settings. Fast scrolling and rapid selection do not show persistent blank rows or delayed presses on supported devices.
12. Assistive technology: Automated and manual tests cover VoiceOver and TalkBack for search, filter controls, row activation, checkbox selection, status announcements, assignment step navigation, validation errors, and completion feedback.

### Gaps

- No primary source defines the correct coach workflow or assignment business rules for this product. The acceptance criteria intentionally define interaction quality and safety; product owners still need to specify permission rules, conflict handling, offline behavior, and whether assignments are atomic or partially successful.

