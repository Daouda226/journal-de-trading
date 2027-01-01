// Imite MetaTrader 5 pour compiler et tester public/JournalDeTrading.mq5 en C++. Ce n'est pas le vrai compilateur MetaEditor.
#pragma once
#include <string>
#include <vector>
#include <map>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <iostream>
#include <algorithm>
#include <functional>
#include <zlib.h>
using uchar = unsigned char;
#include <ctime>
typedef std::string string; typedef long long datetime; typedef unsigned long ulong; typedef unsigned int uint;
template<class T> struct Tab { std::vector<T> v; const T &operator[](int i) const { return v.at(i); } T &operator[](int i) { if (i < 0 || i >= (int)v.size()) { std::cerr << "ERREUR : tableau hors limites " << i << "/" << v.size() << "\n"; abort(); } return v[i]; } };
template<class T> int ArraySize(Tab<T> &a) { return a.v.size(); }
template<class T> int ArrayResize(Tab<T> &a, int n, int = 0) { a.v.resize(n); return n; }
template<class T> int ArrayCopy(Tab<T> &a, Tab<T> &b) { a.v = b.v; return a.v.size(); }
template<class T> bool ArraySort(Tab<T> &a) { std::sort(a.v.begin(), a.v.end()); return true; }
enum { INIT_SUCCEEDED, INIT_PARAMETERS_INCORRECT, WHOLE_ARRAY = -1, CP_UTF8 = 65001, INVALID_HANDLE = -1, PRICE_CLOSE = 1, FILE_READ = 1, FILE_BIN = 4, CHART_MODE = 0, CHART_CANDLES, CHART_AUTOSCROLL, CHART_SHIFT, CHART_SHOW_GRID, CHART_SCALE, CHART_SHOW_BID_LINE, CHART_SHOW_ASK_LINE, CHART_SHOW_LAST_LINE, CHART_SHOW_OHLC, CHART_SHOW_TRADE_LEVELS, CHART_FIRST_VISIBLE_BAR, CHART_VISIBLE_BARS, CHART_END, CHART_CURRENT_POS };
enum ENUM_ALIGN_MODE { ALIGN_LEFT, ALIGN_CENTER, ALIGN_RIGHT }; enum { CHART_SCALEFIX = 200, CHART_FOREGROUND, CHART_WIDTH_IN_BARS, CHART_WIDTH_IN_PIXELS, CHART_COLOR_BACKGROUND, CHART_FIXED_MAX, CHART_FIXED_MIN, OBJ_RECTANGLE, OBJPROP_COLOR, OBJPROP_FILL, OBJPROP_BACK };
enum ENUM_TIMEFRAMES { PERIOD_M1 = 1, PERIOD_M3 = 3, PERIOD_M5 = 5, PERIOD_M15 = 15, PERIOD_M30 = 30, PERIOD_H1 = 60, PERIOD_H2 = 120, PERIOD_H4 = 240, PERIOD_D1 = 1440, PERIOD_W1 = 10080 };
enum { ACCOUNT_TRADE_MODE, ACCOUNT_TRADE_ALLOWED, ACCOUNT_TRADE_EXPERT, ACCOUNT_MARGIN_MODE, ACCOUNT_CURRENCY, ACCOUNT_EQUITY, ACCOUNT_BALANCE, ACCOUNT_MARGIN_FREE, TERMINAL_CONNECTED, TERMINAL_TRADE_ALLOWED, MQL_TRADE_ALLOWED, MQL_TESTER, ACCOUNT_LOGIN, ACCOUNT_SERVER };
enum { ACCOUNT_TRADE_MODE_DEMO, ACCOUNT_TRADE_MODE_REAL = 2, ACCOUNT_MARGIN_MODE_RETAIL_HEDGING = 2 };
enum { SYMBOL_CURRENCY_BASE, SYMBOL_CURRENCY_PROFIT, SYMBOL_TRADE_MODE, SYMBOL_DIGITS, SYMBOL_POINT, SYMBOL_TRADE_STOPS_LEVEL, SYMBOL_TRADE_TICK_SIZE, SYMBOL_VOLUME_STEP, SYMBOL_VOLUME_MIN, SYMBOL_VOLUME_MAX, SYMBOL_TRADE_MODE_FULL = 4 };
enum { CALENDAR_IMPORTANCE_LOW = 1, CALENDAR_IMPORTANCE_HIGH = 3, CALENDAR_TIMEMODE_DATETIME = 0 };
enum ENUM_ORDER_TYPE { ORDER_TYPE_BUY, ORDER_TYPE_SELL };
enum { TRADE_RETCODE_PLACED = 10008, TRADE_RETCODE_DONE = 10009, TRADE_RETCODE_DONE_PARTIAL = 10010, TRADE_RETCODE_TIMEOUT = 10012, TRADE_RETCODE_CONNECTION = 10031 };
enum { POSITION_SYMBOL, POSITION_TYPE, POSITION_SL, POSITION_TICKET = 77, POSITION_MAGIC = 78, POSITION_IDENTIFIER = 79, POSITION_TIME = 80, POSITION_VOLUME = 81, POSITION_PRICE_OPEN = 82, POSITION_TP = 83, DEAL_SYMBOL = 84, DEAL_PRICE = 85, DEAL_SL = 86, DEAL_TP = 87, POSITION_TYPE_BUY = 0, DEAL_TYPE = 40, DEAL_TYPE_BUY = 0, DEAL_TYPE_SELL = 1, TRADE_TRANSACTION_DEAL_ADD = 6, DEAL_ENTRY = 10, DEAL_MAGIC, DEAL_REASON, DEAL_TIME, DEAL_POSITION_ID, DEAL_PROFIT, DEAL_SWAP, DEAL_COMMISSION, DEAL_FEE, DEAL_VOLUME, DEAL_ENTRY_IN = 0, DEAL_ENTRY_OUT = 1, DEAL_REASON_CLIENT = 0, DEAL_REASON_MOBILE = 1, DEAL_REASON_WEB = 2 };
struct MqlDateTime { int year, hour, day_of_week; }; struct MqlRates { datetime time; double open, high, low, close; long tick_volume; int spread; long real_volume; }; struct MqlTick { double bid, ask; datetime time; };
struct MqlCalendarValue { ulong event_id; datetime time; }; struct MqlCalendarEvent { int importance, time_mode; string name; };
struct MqlTradeTransaction { int type; ulong deal; }; struct MqlTradeRequest {}; struct MqlTradeResult {};
// ---- Monde simulé
struct Bande { std::vector<double> mil, haut, bas; };
struct Symb { double bid = 1.1000, ask = 1.1002; string base = "EUR", profit = "USD"; int d = 5; double contrat = 100000; Bande b4, b30; std::vector<double> r4, r30, atr, atr4, c4, h4, l4, c30, o30, h30, l30; std::vector<MqlRates> rates; std::vector<datetime> t4; };
struct Deal { ulong pos; int entree; double profit, frais, vol; datetime t; int type = 0; string s = "EURUSD"; double prix = 0, sl = 0, tp = 0; long long magie = 34300714; };
struct Pos { ulong t; string s; int type; double lots, sl, tp; long long magie = 34300714; double prix = 1.1; datetime t0 = 0; };
namespace M {
  inline std::map<string, Symb> symboles; inline std::vector<Pos> positions; inline datetime maintenant = 1798624800; // 2026-12-30 10:00 GMT
  inline int decalage = 7200; inline bool reel = false, algo = true, hedge = true, calendrier = true, refus = false; inline double solde = 1000; inline std::vector<std::pair<string, std::pair<datetime, int>>> annonces;
  inline std::map<ulong, std::map<int, long long>> deals; inline std::vector<string> alertes; inline ulong ticket = 1; inline bool test = false, connecte = true; inline std::vector<Deal> histoire; inline std::vector<Deal> choix; inline datetime bougie = 1000; inline int minStops = 0; inline bool histoOk = true;
  inline std::vector<std::pair<string, int>> handles; inline string dernierRetour;
  inline std::function<int(const string &, const string &, const string &, string &)> web;
  inline string enc(string s) { return s; }
}
// Graphiques : numéro, symbole, période
namespace M { struct Graph { long id; string s; int p; int ind = 0; int droite = 0; }; inline int photoDroite = 0, photoGauche = 0, largeurFenetre = 100, pixels = 8; inline bool navigue = true; inline std::map<string, datetime> caches; inline double fixeHaut = 0, fixeBas = 0; inline std::vector<Graph> graphs; inline long prochain = 100; inline string photo, fichier; inline int photographie = 0, pret = 1; inline bool photoOk = true; }
inline long ChartFirst() { return M::graphs.empty() ? -1 : M::graphs[0].id; } inline long ChartNext(long g) { for (size_t i = 0; i + 1 < M::graphs.size(); i++) if (M::graphs[i].id == g) return M::graphs[i + 1].id; return -1; }
inline M::Graph &GR(long g) { for (auto &x : M::graphs) if (x.id == g) return x; std::cerr << "graphique inconnu\n"; abort(); } inline string ChartSymbol(long g) { return GR(g).s; } inline ENUM_TIMEFRAMES ChartPeriod(long g) { return (ENUM_TIMEFRAMES)GR(g).p; }
inline long ChartOpen(string s, ENUM_TIMEFRAMES p) { M::graphs.push_back({++M::prochain, s, p}); return M::prochain; } inline bool ChartClose(long g) { std::erase_if(M::graphs, [&](auto &x) { return x.id == g; }); return true; } enum { OBJ_HLINE = 301, OBJ_TREND, OBJ_TRENDBYANGLE, OBJ_ARROWED_LINE, OBJ_FIBO, OBJ_EXPANSION, OBJ_VLINE, OBJPROP_TYPE, OBJPROP_TIMEFRAMES, OBJPROP_PRICE, OBJ_NO_PERIODS = 0, CHART_PRICE_MAX = 320, CHART_PRICE_MIN };
using ENUM_CHART_PROPERTY_INTEGER = int; namespace M { struct Objet { string nom; int type; double a, b; long periodes = 0x1fffff; int f = 0; }; inline std::vector<Objet> objets; inline std::map<int, long> reglages; inline string visibles; inline Objet &OB(const string &n) { for (auto &o : objets) if (o.nom == n) return o; abort(); } }
inline int ObjectsTotal(long, int, int) { return M::objets.size(); } inline string ObjectName(long, int k, int, int) { return M::objets[k].nom; } inline long ObjectGetInteger(long, string n, int p) { auto &o = M::OB(n); return p == OBJPROP_TYPE ? o.type : o.periodes; } inline bool ObjectSetInteger(long, string n, int, long v) { M::OB(n).periodes = v; return true; } inline double ObjectGetDouble(long, string n, int, int k) { auto &o = M::OB(n); return k ? o.b : o.a; } inline int ObjectFind(long, string n) { return M::OB(n).f; } inline double ChartGetDouble(long, int k, int) { return k == CHART_PRICE_MAX ? 1.2 : 1.1; }
inline bool ChartSetInteger(long g, int k, long v) { GR(g); M::reglages[k] = v; return true; } inline void ChartRedraw(long) {} inline long ChartGetInteger(long g, int k) { if (k == CHART_SHOW_GRID || k == CHART_SHOW_BID_LINE || k == CHART_SHOW_ASK_LINE || k == CHART_SHOW_LAST_LINE || k == CHART_SHOW_TRADE_LEVELS) return M::reglages.count(k) ? M::reglages[k] : 1; return k == CHART_COLOR_BACKGROUND ? 40 << 16 : k == CHART_WIDTH_IN_PIXELS ? M::largeurFenetre * M::pixels : k == CHART_VISIBLE_BARS || k == CHART_WIDTH_IN_BARS ? M::largeurFenetre : GR(g).droite + M::largeurFenetre - 1; } inline bool ChartNavigate(long g, int o, int n) { if (M::navigue) GR(g).droite = o == CHART_END ? -n : std::max(0, GR(g).droite - n); return true; }
inline bool ChartSetDouble(long, int k, double v) { (k == CHART_FIXED_MAX ? M::fixeHaut : M::fixeBas) = v; return true; } inline bool ObjectDelete(long, string n) { M::caches.erase(n); return true; } inline bool ObjectCreate(long, string n, int, int, datetime a, double, datetime, double) { M::caches[n] = a; return true; } inline double MathRound(double x) { return std::round(x); } inline bool ChartIndicatorAdd(long g, int, int) { GR(g).ind++; return true; }
namespace M { inline std::map<string, int> retard; inline std::map<string, int> crees; }
inline int BarsCalculated(int h) { auto [s, k] = M::handles[h]; Symb &x = M::symboles[s]; if (M::retard.count(s)) return std::min<int>(M::retard[s], k == 0 || k == 2 || k == 5 ? x.t4.size() : x.rates.size()); return !M::pret ? -1 : x.rates.empty() ? 100 : k == 0 || k == 2 || k == 5 ? x.t4.size() : x.rates.size(); } inline bool IndicatorRelease(int h) { M::crees[M::handles[h].first]++; return true; } inline void Sleep(int) {} inline bool FileDelete(string) { M::fichier = ""; return true; }
namespace M { inline int octetsBmp = 3; inline bool bmpEnvers = false; inline int bordAxe = 98; }
inline bool ChartScreenShot(long g, string nom, int l, int h, ENUM_ALIGN_MODE c) {
  int n = (l - M::bordAxe) / M::pixels; M::photographie = GR(g).p; M::photoGauche = c == ALIGN_LEFT ? GR(g).droite + M::largeurFenetre - 1 : n - 1; if (!M::photoOk) return false;
  M::visibles = ""; for (auto &o : M::objets) if (o.periodes) M::visibles += o.nom + ","; for (int k : {CHART_SHOW_GRID, CHART_SHOW_BID_LINE, CHART_SHOW_ASK_LINE, CHART_SHOW_LAST_LINE, CHART_SHOW_TRADE_LEVELS}) if (ChartGetInteger(g, k)) M::visibles += "reglage,";
  if (nom.find(".bmp") == string::npos) { M::fichier = M::photo; return true; }
  int o = M::octetsBmp, pas = (l * o + 3) / 4 * 4; string b(54 + pas * h, 0); auto ecrire = [&](int k, int v, int nb) { for (int j = 0; j < nb; j++) b[k + j] = v >> 8 * j; }; b[0] = 'B'; b[1] = 'M'; ecrire(10, 54, 4); ecrire(18, l, 4); ecrire(22, M::bmpEnvers ? -h : h, 4); ecrire(28, o * 8, 2);
  auto point = [&](int x, int y, int r, int v, int bl) { if (x < 0 || y < 0 || x >= l || y >= h) return; int k = 54 + (M::bmpEnvers ? y : h - 1 - y) * pas + x * o; b[k] = bl; b[k + 1] = v; b[k + 2] = r; }; for (int y = 0; y < h; y++) for (int x = 0; x < l; x++) point(x, y, 0, 0, 40);
  auto &R = M::symboles[GR(g).s].rates; int bord = l - M::bordAxe, N = R.size(); auto Y = [&](double p) { return (int)(347 * (M::fixeHaut - p) / (M::fixeHaut - M::fixeBas)); };
  for (int k = 0; k * M::pixels < bord; k++) { int i = N - 1 - (M::photoGauche - k); if (i < 0 || i >= N) continue; int x = k * M::pixels + 1; bool monte = R[i].close >= R[i].open; for (int y = std::max(0, Y(R[i].high)); y <= std::min(346, Y(R[i].low)); y++) if (x < bord) point(x, y, 90, 220, 60); for (int y = std::max(0, Y(std::max(R[i].open, R[i].close))); y <= std::min(346, Y(std::min(R[i].open, R[i].close))); y++) for (int d = -2; d <= 2; d++) if (x + d < bord) point(x + d, y, monte ? 90 : 255, monte ? 220 : 255, monte ? 60 : 255); }
  for (int x = 1; x < bord; x++) { for (int y : {405, 470}) if (x % 6 < 3) point(x, y, 144, 144, 144); point(x, 437 + (int)(20 * sin(x / 9.0)), 60, 90, 220); }
  for (int x = 0; x <= bord; x++) for (int y : {0, 349, 351, h - 33}) point(x, y, 255, 255, 255); for (int y = 0; y < h - 32; y++) { point(0, y, 255, 255, 255); point(bord, y, 255, 255, 255); } for (int x = 6; x < 110; x++) for (int y = 358; y < 374; y++) point(x, y, 255, 0, 0); for (int y = 40; y < 340; y += 60) for (int x = bord + 6; x < l - 4; x++) point(x, y, 200, 200, 0);
  M::fichier = b; return true; } inline int FileOpen(string, int) { return M::fichier.empty() ? -1 : 1; } inline void FileClose(int) {} inline uint FileReadArray(int, Tab<char> &r) { r.v.assign(M::fichier.begin(), M::fichier.end()); return r.v.size(); }
inline int H(string s, int k) { M::handles.push_back({s, k}); return M::handles.size() - 1; }
inline int iBands(string s, int p, int, int, double, int) { return H(s, p == PERIOD_H4 ? 0 : 1); } inline int iRSI(string s, int p, int, int) { return H(s, p == PERIOD_H4 ? 2 : 3); } inline int iATR(string s, int p, int) { return H(s, p == PERIOD_H4 ? 5 : 4); }
// n valeurs à partir du décalage d ; la dernière du vecteur simulé est la bougie clôturée la plus récente (décalage 1)
inline int Copie(std::vector<double> &src, int d, int n, Tab<double> &r) { int fin = (int)src.size() - (d - 1); if (d < 1 || fin - n < 0) return -1; r.v.assign(src.begin() + fin - n, src.begin() + fin); return n; }
inline int CopyBuffer(int h, int t, int d, int n, Tab<double> &r) { auto [s, k] = M::handles[h]; Symb &x = M::symboles[s]; if (k < 2) { Bande &b = k ? x.b30 : x.b4; return Copie(t == 0 ? b.mil : t == 1 ? b.haut : b.bas, d, n, r); } return Copie(k == 2 ? x.r4 : k == 3 ? x.r30 : k == 5 ? x.atr4 : x.atr, d, n, r); }
inline int CopyClose(string s, int p, int d, int n, Tab<double> &r) { return Copie(p == PERIOD_H4 ? M::symboles[s].c4 : M::symboles[s].c30, d, n, r); }
inline int CopyOpen(string s, int, int d, int n, Tab<double> &r) { return Copie(M::symboles[s].o30, d, n, r); } inline int StringFind(string s, string x) { size_t p = s.find(x); return p == string::npos ? -1 : (int)p; }
inline int CopyHigh(string s, int p, int d, int n, Tab<double> &r) { return Copie(p == PERIOD_H4 ? M::symboles[s].h4 : M::symboles[s].h30, d, n, r); } inline int CopyLow(string s, int p, int d, int n, Tab<double> &r) { return Copie(p == PERIOD_H4 ? M::symboles[s].l4 : M::symboles[s].l30, d, n, r); }
inline datetime TimeGMT() { return M::maintenant; } inline datetime TimeLocal() { return M::maintenant; } inline datetime TimeTradeServer() { return M::maintenant + M::decalage; }
inline void TimeToStruct(datetime t, MqlDateTime &x) { time_t u = t; tm g; gmtime_r(&u, &g); x.year = g.tm_year + 1900; x.hour = g.tm_hour; x.day_of_week = g.tm_wday; }
inline datetime StringToTime(string s) { tm g{}; sscanf(s.c_str(), "%d.%d.%d %d:%d", &g.tm_year, &g.tm_mon, &g.tm_mday, &g.tm_hour, &g.tm_min); g.tm_year -= 1900; g.tm_mon--; return timegm(&g); }
inline long long AccountInfoInteger(int k) { return k == ACCOUNT_TRADE_MODE ? (M::reel ? 2 : 0) : k == ACCOUNT_LOGIN ? 12345 : k == ACCOUNT_MARGIN_MODE ? (M::hedge ? 2 : 0) : 1; } inline double AccountInfoDouble(int) { return M::solde; } inline string AccountInfoString(int) { return "USD"; }
namespace M { inline int maxBarres = 0; } enum { TERMINAL_MAXBARS = 7001 };
inline int TerminalInfoInteger(int k) { return k == TERMINAL_MAXBARS ? M::maxBarres : k == TERMINAL_CONNECTED ? M::connecte : M::algo; } inline int MQLInfoInteger(int k) { return k == MQL_TESTER ? M::test : M::algo; }
inline datetime TimeCurrent() { return M::maintenant + M::decalage; } inline double MathAbs(double x) { return std::fabs(x); }
inline datetime iTime(string s, int p, int k) { Symb &x = M::symboles[s]; if (x.rates.empty()) return M::bougie; int n = p == PERIOD_H4 ? x.t4.size() : x.rates.size(); return k < 0 || k >= n ? 0 : p == PERIOD_H4 ? x.t4[n - 1 - k] : x.rates[n - 1 - k].time; }
inline int iBarShift(string s, int p, datetime t, bool) { Symb &x = M::symboles[s]; int n = p == PERIOD_H4 ? x.t4.size() : x.rates.size(); for (int k = 0; k < n; k++) if (iTime(s, p, k) <= t) return k; return -1; }
enum { CRYPT_ARCH_ZIP }; namespace M { inline bool sansEntete = false; } inline int CryptEncode(int, Tab<uchar> &b, Tab<uchar> &, Tab<uchar> &z) { uLongf n = compressBound(b.v.size()); z.v.resize(n); compress(z.v.data(), &n, b.v.data(), b.v.size()); z.v.resize(n); if (M::sansEntete) z.v = std::vector<uchar>(z.v.begin() + 2, z.v.end() - 4); return z.v.size(); }
inline int CopyRates(string s, int, int d, int n, Tab<MqlRates> &r) { auto &v = M::symboles[s].rates; int k = std::min<int>(n, (int)v.size() - d); if (k <= 0) return -1; r.v.assign(v.end() - d - k, v.end() - d); return k ? k : -1; }
inline int CopyTime(string s, int p, int, int n, Tab<datetime> &r) { Symb &x = M::symboles[s]; int N = p == PERIOD_H4 ? x.t4.size() : x.rates.size(), k = std::min<int>(n, N); r.v.clear(); for (int j = N - k; j < N; j++) r.v.push_back(p == PERIOD_H4 ? x.t4[j] : x.rates[j].time); return k ? k : -1; } inline double MathMax(double a, double b) { return std::max(a, b); }
inline int StringGetCharacter(string s, int i) { return s[i]; } inline long long StringToInteger(string s) { return atoll(s.c_str()); }
inline bool HistorySelect(datetime a, datetime b) { M::choix.clear(); if (!M::histoOk) return false; for (auto &d : M::histoire) if (d.t >= a && d.t <= b) M::choix.push_back(d); return true; } inline bool HistorySelectByPosition(ulong p) { M::choix.clear(); for (auto &d : M::histoire) if (d.pos == p) M::choix.push_back(d); return true; } inline int HistoryDealsTotal() { return M::choix.size(); } inline ulong HistoryDealGetTicket(int i) { return 900000 + i; }
inline double HistoryDealGetDouble(ulong d, int k) { Deal &x = M::choix[d - 900000]; return k == DEAL_PROFIT ? x.profit : k == DEAL_COMMISSION ? x.frais : k == DEAL_VOLUME ? x.vol : k == DEAL_PRICE ? x.prix : k == DEAL_SL ? x.sl : k == DEAL_TP ? x.tp : 0; } inline string HistoryDealGetString(ulong d, int) { return M::choix[d - 900000].s; } inline string EnumToString(ENUM_TIMEFRAMES p) { return p == PERIOD_M30 ? "PERIOD_M30" : p == PERIOD_H1 ? "PERIOD_H1" : p == PERIOD_H4 ? "PERIOD_H4" : "PERIOD_M15"; }
inline bool SymbolSelect(string s, bool) { return M::symboles.count(s); } inline bool SymbolInfoTick(string s, MqlTick &k) { if (!M::symboles.count(s)) return false; Symb &x = M::symboles[s]; k = {x.bid, x.ask, TimeTradeServer()}; return true; }
inline string SymbolInfoString(string s, int k) { return k == SYMBOL_CURRENCY_BASE ? M::symboles[s].base : M::symboles[s].profit; }
inline long long SymbolInfoInteger(string s, int k) { return k == SYMBOL_DIGITS ? M::symboles[s].d : k == SYMBOL_TRADE_STOPS_LEVEL ? M::minStops : 4; }
inline double SymbolInfoDouble(string s, int k) { return k == SYMBOL_POINT || k == SYMBOL_TRADE_TICK_SIZE ? std::pow(10, -M::symboles[s].d) : k == SYMBOL_VOLUME_MAX ? 50 : 0.01; }
inline int CalendarValueHistory(Tab<MqlCalendarValue> &v, datetime a, datetime b, const void *, string m) { v.v.clear(); if (!M::calendrier) return -1; int i = 0; for (auto &x : M::annonces) { if (x.first == m && x.second.first >= a && x.second.first < b) v.v.push_back({(ulong)i, x.second.first}); i++; } return v.v.size(); }
inline bool CalendarEventById(ulong i, MqlCalendarEvent &e) { e = {M::annonces[i].second.second, 0, "Emploi \"US\""}; return true; }
inline int PositionsTotal() { return M::positions.size(); } inline int choisie = -1; inline string PositionGetSymbol(int i) { choisie = i; return M::positions[i].s; }
inline bool PositionSelectByTicket(ulong t) { for (size_t i = 0; i < M::positions.size(); i++) if (M::positions[i].t == t) { choisie = i; return true; } return false; }
inline string PositionGetString(int) { return M::positions[choisie].s; } inline long long PositionGetInteger(int k) { auto &p = M::positions[choisie]; return k == POSITION_TICKET || k == POSITION_IDENTIFIER ? (long long)p.t : k == POSITION_MAGIC ? p.magie : k == POSITION_TIME ? p.t0 : p.type; } inline double PositionGetDouble(int k) { auto &p = M::positions[choisie]; return k == POSITION_VOLUME ? p.lots : k == POSITION_PRICE_OPEN ? p.prix : k == POSITION_TP ? p.tp : p.sl; }
inline bool HistoryDealSelect(ulong d) { return M::deals.count(d); } inline long long HistoryDealGetInteger(ulong d, int k) { if (d >= 900000) { Deal &x = M::choix[d - 900000]; return k == DEAL_ENTRY ? x.entree : k == DEAL_MAGIC ? x.magie : k == DEAL_TYPE ? x.type : k == DEAL_POSITION_ID ? (long long)x.pos : x.t; } return M::deals[d][k]; }
inline bool OrderCalcProfit(ENUM_ORDER_TYPE t, string s, double l, double a, double b, double &p) { p = (t == ORDER_TYPE_BUY ? b - a : a - b) * M::symboles[s].contrat * l; return true; }
inline bool OrderCalcMargin(ENUM_ORDER_TYPE, string s, double l, double p, double &m) { m = l * p * M::symboles[s].contrat / 500; return true; }
struct CTrade { uint code = 0; double vol = 0, px = 0; void SetExpertMagicNumber(ulong) {} void SetDeviationInPoints(ulong) {} bool SetTypeFillingBySymbol(string) { return true; }
  bool PositionOpen(string s, ENUM_ORDER_TYPE t, double l, double p, double sl, double tp, string) { if (M::refus) { code = 10019; return false; } M::positions.push_back({M::ticket, s, t, l, sl, tp}); M::histoire.push_back({M::ticket, 0, 0, -.5, l, TimeTradeServer()}); M::ticket++; code = TRADE_RETCODE_DONE; vol = l; px = p; return true; }
  bool PositionClose(ulong t) { for (size_t i = 0; i < M::positions.size(); i++) if (M::positions[i].t == t) { M::positions.erase(M::positions.begin() + i); return true; } return false; }
  uint ResultRetcode() { return code; } ulong ResultOrder() { return M::ticket - 1; } ulong ResultDeal() { return 0; } double ResultVolume() { return vol; } double ResultPrice() { return px; } string ResultRetcodeDescription() { return "refus simule"; } };
inline double MathFloor(double x) { return std::floor(x); } inline double MathCeil(double x) { return std::ceil(x); } inline double MathMin(double a, double b) { return std::min(a, b); } inline double NormalizeDouble(double x, int d) { double p = std::pow(10, d); return std::round(x * p) / p; }
inline string DoubleToString(double x, int d) { char b[64]; snprintf(b, 64, "%.*f", d, x); return b; } inline string IntegerToString(long long x) { return std::to_string(x); } inline double StringToDouble(string s) { return atof(s.c_str()); }
enum { TIME_DATE = 1, TIME_MINUTES = 2 }; inline void StringToUpper(string &s) { for (char &c : s) c = toupper(c); } inline string TimeToString(datetime t, int) { time_t u = t; tm g; gmtime_r(&u, &g); char b[40]; strftime(b, 40, "%Y.%m.%d %H:%M", &g); return b; }
inline int StringLen(string s) { return s.size(); } inline string StringSubstr(string s, int a, int n) { return s.substr(a, n); }
inline int StringSplit(string s, char c, Tab<string> &r) { r.v.clear(); size_t a = 0, b; while ((b = s.find(c, a)) != string::npos) { r.v.push_back(s.substr(a, b - a)); a = b + 1; } r.v.push_back(s.substr(a)); return r.v.size(); }
inline void StringTrimLeft(string &s) { s.erase(0, s.find_first_not_of(" ")); } inline void StringTrimRight(string &s) { s.erase(s.find_last_not_of(" ") + 1); }
inline int StringReplace(string &s, string a, string b) { size_t p = 0; int n = 0; while ((p = s.find(a, p)) != string::npos) { s.replace(p, a.size(), b); p += b.size(); n++; } return n; }
inline int StringToCharArray(string s, Tab<char> &r, int, int, int) { r.v.assign(s.begin(), s.end()); r.v.push_back(0); return r.v.size(); } inline string CharArrayToString(Tab<char> &r, int, int, int) { return string(r.v.begin(), r.v.end()); }
inline int WebRequest(string m, string u, string h, int, Tab<char> &d, Tab<char> &r, string &) { string rep; int c = M::web(u, h, string(d.v.begin(), d.v.end()), rep); r.v.assign(rep.begin(), rep.end()); return c; }
inline void ResetLastError() {} inline int GetLastError() { return 4014; } inline void EventSetTimer(int) {} inline void EventKillTimer() {} inline void Comment(string) {} inline void Alert(string s) { M::alertes.push_back(s); }
template<class... A> void Print(A... a) { ((M::dernierRetour = string(a)), ...); }
