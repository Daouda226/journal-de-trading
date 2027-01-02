#!/bin/sh
# Traduit le programme MT5 en C++, le compile avec un MetaTrader simulé et vérifie chaque règle (g++ requis)
set -e
cd "$(dirname "$0")/mt5"
sed -E -e '/^#(property|include)/d' -e 's/^input /static /' \
  -e 's/(double|string|int|char|ulong|datetime|MqlCalendarValue|MqlRates|uchar) &([a-z]+)\[\]/Tab<\1> \&\2/g' \
  -e 's/^( *)double +((([A-Za-z0-9]+)\[\],?)+);/\1Tab<double> \2;/' -e '/Tab<double> /s/\[\]//g' \
  -e 's/^( *)(string|int|long|char|ulong|datetime|MqlCalendarValue|MqlRates|Rejoue|uchar) +([A-Za-z0-9]+)\[\];.*/\1Tab<\2> \3;/' ../../public/JournalDeTrading.mq5 > programme.inc
g++ -std=c++20 -Wall -Wno-unused -Wno-comment -Wno-misleading-indentation -Wno-maybe-uninitialized -o essais essais.cpp -lz
./essais "$@"
