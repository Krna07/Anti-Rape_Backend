/**
 * Offsets a coordinate by a random 200–300 m in a random direction.
 * Uses the spherical earth (haversine) formula with R = 6371000 m.
 *
 * @param {number} lat - Latitude in decimal degrees
 * @param {number} lng - Longitude in decimal degrees
 * @returns {{ lat: number, lng: number }}
 */
function fuzzLocation(lat, lng) {
  const R = 6371000; // Earth radius in metres

  const bearing = Math.random() * 2 * Math.PI; // random bearing in radians (0–2π)
  const distance = 200 + Math.random() * 100;  // random distance 200–300 m

  const lat1 = lat * Math.PI / 180;
  const lng1 = lng * Math.PI / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(distance / R) +
    Math.cos(lat1) * Math.sin(distance / R) * Math.cos(bearing)
  );

  const lng2 = lng1 + Math.atan2(
    Math.sin(bearing) * Math.sin(distance / R) * Math.cos(lat1),
    Math.cos(distance / R) - Math.sin(lat1) * Math.sin(lat2)
  );

  return {
    lat: lat2 * 180 / Math.PI,
    lng: lng2 * 180 / Math.PI,
  };
}

module.exports = { fuzzLocation };
