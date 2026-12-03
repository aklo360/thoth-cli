// Births before standard time: with the birthplace's longitude, the place's own local mean time is used.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {zonedTimeToUtc} from '../src/shared/timezone.mjs';

test('Einstein, Ulm, 14 March 1879, 11:30: Ulm ran 13.5 minutes behind Berlin', () => {
  assert.equal(zonedTimeToUtc('1879-03-14', '11:30', 'Europe/Berlin').toISOString(), '1879-03-14T10:36:32.000Z');           // the zone's reference city
  assert.equal(zonedTimeToUtc('1879-03-14', '11:30', 'Europe/Berlin', 9.9876).toISOString(), '1879-03-14T10:50:03.000Z');   // Ulm itself
});
test('a longitude changes nothing once the zone has standard time', () => {
  assert.equal(zonedTimeToUtc('1955-04-18', '01:15', 'America/New_York', -74.66).toISOString(), zonedTimeToUtc('1955-04-18', '01:15', 'America/New_York').toISOString());
  assert.equal(zonedTimeToUtc('2000-01-01', '12:00', 'Europe/London', -0.1278).toISOString(), '2000-01-01T12:00:00.000Z');
});
test('a longitude out of range is refused', () => {
  assert.throws(() => zonedTimeToUtc('1879-03-14', '11:30', 'Europe/Berlin', 400), RangeError);
});
