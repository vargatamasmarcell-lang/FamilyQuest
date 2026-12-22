#!/bin/sh
set -eu

osmium tags-filter "$1" \
  r/admin_level=8 \
  nwr/tourism=zoo,aquarium,theme_park,museum,gallery \
  nwr/historic=castle,palace \
  nwr/amenity=restaurant,public_bath,parking,toilets \
  nwr/leisure=playground,water_park,swimming_area,beach_resort,amusement_park,sports_centre \
  -o "$2"
