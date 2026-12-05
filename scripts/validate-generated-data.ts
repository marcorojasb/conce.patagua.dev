import { CHILE_WEEKDAY_HOLIDAYS, chileDate } from '../src/lib/chile-time.ts';
import { buildDataQualityReport, MISSING_SCHEDULE_TITLE } from '../src/lib/data-quality.ts';

const report = buildDataQualityReport();
const failures = report.issues.filter((issue) => issue.severity === 'error');
const warnings = report.issues.filter((issue) => issue.severity === 'warning');

if (failures.length > 0) {
  console.error('Generated data validation failed:');
  for (const failure of failures) console.error(`  - ${failure.detail}`);
  if (warnings.length > 0) {
    console.error('Warnings:');
    for (const warning of warnings) console.error(`  - ${warning.detail}`);
  }
  process.exit(1);
}

const missingSchedule = warnings.filter((warning) => warning.title === MISSING_SCHEDULE_TITLE);
const otherWarnings = warnings.filter((warning) => warning.title !== MISSING_SCHEDULE_TITLE);
if (missingSchedule.length > 0) {
  console.warn(
    `Warning: ${missingSchedule.length} GTFS directions have no schedule (sample: ${missingSchedule
      .slice(0, 10)
      .map((warning) => warning.detail.split(' es un sentido')[0])
      .join(', ')}).`,
  );
}
for (const warning of otherWarnings) console.warn(`Warning: ${warning.detail}`);

// Pasado el último festivo de la lista, la 201 iría por la lista del operador en los festivos que falten.
const lastHoliday = CHILE_WEEKDAY_HOLIDAYS[CHILE_WEEKDAY_HOLIDAYS.length - 1];
const daysLeft = (Date.parse(lastHoliday) - Date.parse(chileDate(new Date()))) / 86_400_000;
if (daysLeft < 60) {
  console.warn(
    `Warning: CHILE_WEEKDAY_HOLIDAYS (src/lib/chile-time.ts) llega hasta ${lastHoliday}: agregar los festivos que siguen.`,
  );
}
console.log(
  `Generated data OK: ${report.routeCount} routes, ${report.stopCount} GTFS stops, ${report.scheduledRouteCount} scheduled routes.`,
);
