//+------------------------------------------------------------------+
//| Journal de trading : passe les ordres demandes dans              |
//| l'application, seulement si le plan de trading est respecte.     |
//| Il ne choisit jamais un trade tout seul.                         |
//+------------------------------------------------------------------+
#property copyright "Journal de trading"
#property version   "1.40"
#include <Trade\Trade.mqh>

input string AdresseSite="https://journal-de-trading.bilyboyouedraogo1.workers.dev"; // Adresse du site
input string CodeLiaison="";              // Code de liaison (application, Reglages)
input string Symboles="EURUSD,GBPUSD,USDCHF,GOLD"; // Symboles, comme dans MT5
input double RisquePourcent=0;            // Risque par trade en % (obligatoire, 2 au plus)
input double GainMinimum=2.0;             // Objectif : nombre de fois le risque
input bool   AutoriserCompteReel=false;   // Autoriser le compte reel
input bool   GardienActif=false;          // Gardien : fermer les trades manuels hors plan
input int    HeureDebut=7;                // Debut (heure GMT)
input int    HeureFin=14;                 // Fin (heure GMT)
input int    MinutesAnnonce=30;           // Minutes sans trade avant une annonce importante
input int    MinutesApres=30;             // Minutes sans trade apres une annonce importante
input int    PertesParJour=2;             // Arret apres ce nombre de pertes dans la journee
input int    PertesParSemaine=3;          // Arret apres ce nombre de pertes dans la semaine
input int    PeriodeRSI=34;               // RSI : periode
input int    PeriodeBandes=20;            // Bollinger : periode
input double EcartBandes=2.0;             // Bollinger : ecart
input int    BougiesResserrees=5;         // Bougies resserrees avant la cassure
input double SeuilResserrement=25;        // Resserre : parmi les x % les plus faibles
input int    BougiesComparees=100;        // ... des y dernieres bougies
input int    PeriodeATR=14;               // Volatilite : periode ATR
input int    BougiesPente=5;              // H4 : pente de la bande du milieu, sur x bougies
input double PenteMinimum=0.25;           // H4 : pente minimum, en part de l'ATR H4
input double CorpsMinimum=0.5;            // Cassure : corps minimum, en part de la bougie
input double MargeStop=0.1;               // Stop : marge, en part de l'ATR M30
input int    TestDecalage=2;              // Test sur le passe : avance du serveur sur GMT (heures)
input int    TestStop=1;                  // Test : stop 1 = celui du plan, 2 = bande du milieu

#define MAGIQUE 34300714
// Ordre des verifications : tendance, cassure, resserrement, RSI, horaires, annonces, volatilite et corps, marche ouvert, limites
#define REGLES 9

string noms[];
int hBandesH4[];
int hRsiH4[];
int hBandesM30[];
int hRsiM30[];
int hAtr[];
int hAtrH4[];
CTrade trade;
string resultats="";       // comptes rendus pas encore recus par le site
string message="Demarrage";
datetime dernierEchange=0;
datetime pauseVue=0;
string pause="";           // limite de pertes atteinte
datetime calendrierVu=0;
bool calendrierOk=false;
datetime annoncesVues=0;
string annonces="null";    // annonces importantes envoyees a l'application
ulong aControler[];         // positions manuelles a controler par le gardien

datetime derniere[];        // test : derniere bougie M30 traitee
ulong suivis[];             // positions que le journal veut voir cloturees

#define FICHIER_PHOTO "journal-photo.png"
string photoId="";          // photo du graphique demandee par l'application
string photoSymbole="";
ENUM_TIMEFRAMES photoPeriode=PERIOD_M30;
long photoGraphique=0;      // graphique ouvert expres, a refermer
int photoBandes=INVALID_HANDLE;
int photoRsi=INVALID_HANDLE;
int photoAttente=0;

//+------------------------------------------------------------------+
int OnInit()
  {
   int n=StringSplit(Symboles,',',noms);
   ArrayResize(hBandesH4,n);
   ArrayResize(hRsiH4,n);
   ArrayResize(hBandesM30,n);
   ArrayResize(hRsiM30,n);
   ArrayResize(hAtr,n);
   ArrayResize(hAtrH4,n);
   ArrayResize(derniere,n);
   for(int i=0; i<n; i++)
     {
      derniere[i]=0;
      StringTrimLeft(noms[i]);
      StringTrimRight(noms[i]);
      if(!SymbolSelect(noms[i],true))
        {
         Alert("Journal : symbole introuvable : "+noms[i]+". Corrigez le parametre Symboles.");
         return(INIT_PARAMETERS_INCORRECT);
        }
      hBandesH4[i]=iBands(noms[i],PERIOD_H4,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
      hRsiH4[i]=iRSI(noms[i],PERIOD_H4,PeriodeRSI,PRICE_CLOSE);
      hBandesM30[i]=iBands(noms[i],PERIOD_M30,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
      hRsiM30[i]=iRSI(noms[i],PERIOD_M30,PeriodeRSI,PRICE_CLOSE);
      hAtr[i]=iATR(noms[i],PERIOD_M30,PeriodeATR);
      hAtrH4[i]=iATR(noms[i],PERIOD_H4,PeriodeATR);
     }
   trade.SetExpertMagicNumber(MAGIQUE);
   trade.SetDeviationInPoints(20);
   EventSetTimer(3);
   Afficher();
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   FinirPhoto();
   Comment("");
  }

void OnTick()
  {
   if(EnTest())
      Tester();
  }

void OnTimer()
  {
   if(EnTest())
      return;
   Garder();
   if(photoId!="")
      ContinuerPhoto();
   // Hors des horaires du plan, un echange toutes les 6 secondes suffit
   if(!DansHoraires() && resultats=="" && TimeLocal()-dernierEchange<6)
      return;
   Echanger();
   Afficher();
  }

//+------------------------------------------------------------------+
//| Test du plan sur le passe (testeur de strategie de MT5)          |
//+------------------------------------------------------------------+
bool EnTest()
  {
   return(MQLInfoInteger(MQL_TESTER)!=0);
  }

// Le testeur ne connait pas l'heure GMT : on la deduit de l'heure du serveur
datetime HeureGmt()
  {
   return(EnTest() ? TimeCurrent()-TestDecalage*3600 : TimeGMT());
  }

// A chaque nouvelle bougie M30, prend le trade si le plan est respecte.
// Les annonces economiques ne sont pas disponibles dans le testeur : cette regle est ignoree.
void Tester()
  {
   for(int i=0; i<ArraySize(noms); i++)
     {
      datetime t=iTime(noms[i],PERIOD_M30,0);
      if(t==0 || t==derniere[i] || !MarcheOuvert(noms[i]))
         continue;
      derniere[i]=t;
      for(int k=0; k<2; k++)
        {
         bool achat=(k==0);
         if(Verifier(i,achat)!=ToutBon())
            continue;
         double stop=StopTest(i,achat);
         if(stop>0)
            Executer("test",noms[i],achat,stop);
         resultats="";
        }
     }
  }

double StopTest(int i,bool achat)
  {
   double r[];
   if(TestStop==2)
      return(Lire(hBandesM30[i],0,1,r) ? r[0] : 0);
   return(StopPlan(i,achat));
  }

// Stop du plan : au-dela des bougies resserrees et de la cassure, avec une marge. 0 si inconnu.
double StopPlan(int i,bool achat)
  {
   double r[],atr[];
   MqlTick k;
   int n=BougiesResserrees+1;
   int lus=achat ? CopyLow(noms[i],PERIOD_M30,1,n,r) : CopyHigh(noms[i],PERIOD_M30,1,n,r);
   if(lus!=n || !Lire(hAtr[i],0,1,atr) || !SymbolInfoTick(noms[i],k))
      return(0);
   double x=r[0];
   for(int j=1; j<n; j++)
      x=achat ? MathMin(x,r[j]) : MathMax(x,r[j]);
   // Une vente se ferme au prix Ask : on ajoute le spread
   x=achat ? x-MargeStop*atr[0] : x+MargeStop*atr[0]+(k.ask-k.bid);
   return(NormalizeDouble(x,(int)SymbolInfoInteger(noms[i],SYMBOL_DIGITS)));
  }

//+------------------------------------------------------------------+
//| Etat du compte                                                   |
//+------------------------------------------------------------------+
bool CompteReel()
  {
   return(AccountInfoInteger(ACCOUNT_TRADE_MODE)!=ACCOUNT_TRADE_MODE_DEMO);
  }

// Vide si les ordres sont permis, sinon la raison
string Blocage()
  {
   if(RisquePourcent<=0 || RisquePourcent>2)
      return("Votre plan : mettez RisquePourcent a 2 au plus dans MT5");
   if(GainMinimum<2)
      return("Votre plan : mettez GainMinimum a 2 au moins dans MT5");
   if(EnTest())
      return("");
   if(CompteReel() && !AutoriserCompteReel)
      return("Compte reel non autorise dans MT5");
   if(!TerminalInfoInteger(TERMINAL_CONNECTED))
      return("MT5 n'est pas connecte au courtier");
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) || !MQLInfoInteger(MQL_TRADE_ALLOWED))
      return("Activez Algo Trading dans MT5");
   if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) || !AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
      return("Le courtier refuse les ordres automatiques sur ce compte");
   return("");
  }

bool DansHoraires()
  {
   MqlDateTime t;
   TimeToStruct(HeureGmt(),t);
   return(t.hour>=HeureDebut && t.hour<HeureFin);
  }

//+------------------------------------------------------------------+
//| Regles du plan                                                   |
//+------------------------------------------------------------------+
// Les n dernieres valeurs de bougies cloturees. r[n-1] est la plus recente.
bool Lire(int handle,int tampon,int n,double &r[])
  {
   return(handle!=INVALID_HANDLE && CopyBuffer(handle,tampon,1,n,r)==n);
  }

// Vrai seulement si le calendrier repond et ne contient aucune annonce importante proche, avant ou apres
bool SansAnnonce(string symbole)
  {
   if(EnTest())
      return(true);
   MqlCalendarValue v[];
   datetime t=TimeTradeServer();
   // Un calendrier vide sur deux semaines est un calendrier en panne
   if(TimeLocal()-calendrierVu>600)
     {
      calendrierVu=TimeLocal();
      calendrierOk=(CalendarValueHistory(v,t-7*86400,t+7*86400,NULL,"USD")>0);
     }
   if(!calendrierOk)
      return(false);
   string monnaies[2];
   monnaies[0]=SymbolInfoString(symbole,SYMBOL_CURRENCY_BASE);
   monnaies[1]=SymbolInfoString(symbole,SYMBOL_CURRENCY_PROFIT);
   for(int k=0; k<2; k++)
     {
      if(StringLen(monnaies[k])!=3 || StringSubstr(monnaies[k],0,1)=="X")
         continue;
      ResetLastError();
      int n=CalendarValueHistory(v,t-MinutesApres*60-60,t+MinutesAnnonce*60+60,NULL,monnaies[k]);
      if(n<0)
         return(false);
      for(int j=0; j<n; j++)
        {
         MqlCalendarEvent e;
         if(!CalendarEventById(v[j].event_id,e))
            return(false);
         if(e.importance==CALENDAR_IMPORTANCE_HIGH && e.time_mode==CALENDAR_TIMEMODE_DATETIME)
            return(false);
        }
     }
   return(true);
  }

bool MarcheOuvert(string symbole)
  {
   MqlTick k;
   if(!SymbolInfoTick(symbole,k) || k.bid<=0 || k.ask<=0)
      return(false);
   return(TimeTradeServer()-k.time<120 && SymbolInfoInteger(symbole,SYMBOL_TRADE_MODE)==SYMBOL_TRADE_MODE_FULL);
  }

bool EstOr(string symbole)
  {
   return(StringFind(symbole,"GOLD")>=0 || StringFind(symbole,"XAU")>=0);
  }

// Au plus une paire de devises a la fois, et deux trades en tout avec l'or. sauf : position a ne pas compter.
bool PlaceLibre(string symbole,ulong sauf)
  {
   int total=0;
   for(int i=PositionsTotal()-1; i>=0; i--)
     {
      string s=PositionGetSymbol(i);
      if(s=="")
         return(false);
      if(sauf>0 && (ulong)PositionGetInteger(POSITION_TICKET)==sauf)
         continue;
      if(s==symbole || (!EstOr(s) && !EstOr(symbole)))
         return(false);
      total++;
     }
   return(total<2);
  }

// Vide si les limites de pertes ne sont pas atteintes, sinon la raison. Jours et semaines en heure GMT.
string Pause()
  {
   datetime t=HeureGmt();
   if(pauseVue==t && t>0)
      return(pause);
   pauseVue=t;
   pause="Historique des trades illisible";
   MqlDateTime m;
   TimeToStruct(t,m);
   long decalage=EnTest() ? TestDecalage*3600 : Decalage();
   long jour=(long)t-(long)t%86400;
   long semaine=jour-((m.day_of_week+6)%7)*86400;
   if(!HistorySelect((datetime)(semaine+decalage),(datetime)((long)t+decalage+86400)))
      return(pause);
   ulong ids[];
   double gains[];
   long fins[];
   int n=0;
   for(int i=0; i<HistoryDealsTotal(); i++)
     {
      ulong d=HistoryDealGetTicket(i);
      long type=HistoryDealGetInteger(d,DEAL_TYPE);
      ulong id=(ulong)HistoryDealGetInteger(d,DEAL_POSITION_ID);
      if(id==0 || (type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL))
         continue;
      int p=-1;
      for(int j=0; j<n; j++)
         if(ids[j]==id)
            p=j;
      if(p<0)
        {
         p=n;
         n++;
         ArrayResize(ids,n);
         ArrayResize(gains,n);
         ArrayResize(fins,n);
         ids[p]=id;
         gains[p]=0;
         fins[p]=0;
        }
      gains[p]+=HistoryDealGetDouble(d,DEAL_PROFIT)+HistoryDealGetDouble(d,DEAL_SWAP)+HistoryDealGetDouble(d,DEAL_COMMISSION)+HistoryDealGetDouble(d,DEAL_FEE);
      if(HistoryDealGetInteger(d,DEAL_ENTRY)!=DEAL_ENTRY_IN)
         fins[p]=HistoryDealGetInteger(d,DEAL_TIME);
     }
   int perdusJour=0;
   int perdusSemaine=0;
   for(int j=0; j<n; j++)
     {
      if(fins[j]==0 || gains[j]>=0 || PositionSelectByTicket(ids[j]))
         continue;
      perdusSemaine++;
      if(fins[j]>=jour+decalage)
         perdusJour++;
     }
   pause="";
   if(perdusSemaine>=PertesParSemaine)
      pause=IntegerToString(perdusSemaine)+" pertes cette semaine : arret jusqu'a lundi";
   else if(perdusJour>=PertesParJour)
      pause=IntegerToString(perdusJour)+" pertes aujourd'hui : arret jusqu'a demain";
   return(pause);
  }

string Bit(bool x)
  {
   return(x ? "1" : "0");
  }

// Une suite de 0 et de 1, une par regle. Une donnee manquante donne 0.
string Verifier(int i,bool achat)
  {
   string s=noms[i];
   double mil4[],atr4[],rsi4[],clo4[];
   double haut[],bas[],mil[],rsi[],clo[],ouv[],hi[],lo[],atr[];
   bool tendance=false,cassure=false,resserre=false,force=false,volatil=false;
   // H4 : cloture et RSI du bon cote, et bande du milieu qui avance assez dans ce sens
   if(Lire(hBandesH4[i],0,BougiesPente+1,mil4) && Lire(hAtrH4[i],0,1,atr4) && Lire(hRsiH4[i],0,1,rsi4) && CopyClose(s,PERIOD_H4,1,1,clo4)==1 && atr4[0]>0)
     {
      double pente=mil4[BougiesPente]-mil4[0];
      double seuilPente=PenteMinimum*atr4[0];
      tendance=achat ? (rsi4[0]>50 && clo4[0]>mil4[BougiesPente] && pente>=seuilPente) : (rsi4[0]<50 && clo4[0]<mil4[BougiesPente] && -pente>=seuilPente);
     }
   // M30 : la derniere bougie cloturee vient de sortir de la bande
   int n=BougiesComparees+1;
   if(Lire(hBandesM30[i],1,n,haut) && Lire(hBandesM30[i],2,n,bas) && Lire(hBandesM30[i],0,n,mil) && CopyClose(s,PERIOD_M30,1,2,clo)==2)
     {
      int d=n-1;
      cassure=achat ? (clo[1]>haut[d] && clo[0]<=haut[d-1]) : (clo[1]<bas[d] && clo[0]>=bas[d-1]);
      // Bandes resserrees avant la cassure : chaque ecart est parmi les plus faibles
      double ecarts[];
      ArrayResize(ecarts,BougiesComparees);
      bool valide=true;
      for(int j=0; j<BougiesComparees; j++)
        {
         if(mil[j]<=0)
            valide=false;
         else
            ecarts[j]=(haut[j]-bas[j])/mil[j];
        }
      if(valide && BougiesResserrees<BougiesComparees)
        {
         double tri[];
         ArrayCopy(tri,ecarts);
         ArraySort(tri);
         double seuil=tri[(int)MathFloor((BougiesComparees-1)*SeuilResserrement/100.0)];
         resserre=true;
         for(int j=BougiesComparees-BougiesResserrees; j<BougiesComparees; j++)
            if(ecarts[j]>seuil)
               resserre=false;
        }
     }
   if(Lire(hRsiM30[i],0,1,rsi))
      force=achat ? (rsi[0]>=50 && rsi[0]<=70) : (rsi[0]>=30 && rsi[0]<=50);
   // Volatilite : la bougie de cassure atteint la moyenne (ATR) d'avant, avec un corps franc dans le sens du trade
   if(Lire(hAtr[i],0,2,atr) && CopyHigh(s,PERIOD_M30,1,1,hi)==1 && CopyLow(s,PERIOD_M30,1,1,lo)==1 && CopyOpen(s,PERIOD_M30,1,1,ouv)==1 && CopyClose(s,PERIOD_M30,1,1,clo)==1)
     {
      double taille=hi[0]-lo[0];
      double corps=achat ? clo[0]-ouv[0] : ouv[0]-clo[0];
      volatil=(atr[0]>0 && taille>=atr[0] && corps>=CorpsMinimum*taille-0.0000001);
     }
   return(Bit(tendance)+Bit(cassure)+Bit(resserre)+Bit(force)+Bit(DansHoraires())+Bit(SansAnnonce(s))+Bit(volatil)+Bit(MarcheOuvert(s))+Bit(PlaceLibre(s,0) && Pause()==""));
  }

string ToutBon()
  {
   string r="";
   for(int i=0; i<REGLES; i++)
      r+="1";
   return(r);
  }

//+------------------------------------------------------------------+
//| Echange avec le site                                             |
//+------------------------------------------------------------------+
string Propre(string t)
  {
   StringReplace(t,"\\"," ");
   StringReplace(t,"\"","'");
   StringReplace(t,"\r"," ");
   StringReplace(t,"\n"," ");
   return(t);
  }

// Avance du courtier sur GMT en secondes, arrondie au quart d'heure
long Decalage()
  {
   return((long)MathFloor(((double)(TimeTradeServer()-TimeGMT()))/900.0+0.5)*900);
  }

// Empreinte du compte MT5 : le site distingue deux comptes sans connaitre leur numero
string Courtier()
  {
   string s=IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+"/"+AccountInfoString(ACCOUNT_SERVER);
   uint h=5381;
   for(int i=0; i<StringLen(s); i++)
      h=h*33+(uint)StringGetCharacter(s,i);
   return(IntegerToString((long)h));
  }

// Positions suivies qui sont maintenant fermees, avec leur vrai resultat (frais compris)
string Fermetures()
  {
   string s="";
   if(!TerminalInfoInteger(TERMINAL_CONNECTED))
      return(s);
   for(int i=0; i<ArraySize(suivis); i++)
     {
      if(PositionSelectByTicket(suivis[i]) || !HistorySelectByPosition(suivis[i]))
         continue;
      double entre=0;
      double sorti=0;
      double gain=0;
      long fin=0;
      for(int j=0; j<HistoryDealsTotal(); j++)
        {
         ulong d=HistoryDealGetTicket(j);
         gain+=HistoryDealGetDouble(d,DEAL_PROFIT)+HistoryDealGetDouble(d,DEAL_SWAP)+HistoryDealGetDouble(d,DEAL_COMMISSION)+HistoryDealGetDouble(d,DEAL_FEE);
         if(HistoryDealGetInteger(d,DEAL_ENTRY)==DEAL_ENTRY_IN)
            entre+=HistoryDealGetDouble(d,DEAL_VOLUME);
         else
           {
            sorti+=HistoryDealGetDouble(d,DEAL_VOLUME);
            fin=HistoryDealGetInteger(d,DEAL_TIME);
           }
        }
      if(entre<=0 || sorti<entre-0.000001)
         continue;
      if(s!="")
         s+=",";
      s+="{\"t\":\""+IntegerToString((long)suivis[i])+"\",\"g\":"+DoubleToString(gain,2)+",\"f\":"+IntegerToString(fin-Decalage())+"}";
     }
   return(s);
  }

// Annonces importantes d'hier soir a demain, en heure GMT. "null" si le calendrier ne repond pas.
string Annonces()
  {
   if(annoncesVues>0 && TimeLocal()-annoncesVues<600 && annonces!="null")
      return(annonces);
   annoncesVues=TimeLocal();
   annonces="null";
   datetime t=TimeTradeServer();
   long decalage=Decalage();
   string monnaies[];
   StringSplit("USD,EUR,GBP,CHF",',',monnaies);
   string s="";
   int total=0;
   int nombre=0;
   for(int k=0; k<ArraySize(monnaies); k++)
     {
      MqlCalendarValue v[];
      int n=CalendarValueHistory(v,t-86400,t+2*86400,NULL,monnaies[k]);
      if(n<0)
         return(annonces);
      total+=n;
      for(int j=0; j<n && nombre<60; j++)
        {
         MqlCalendarEvent e;
         if(!CalendarEventById(v[j].event_id,e))
            return(annonces);
         if(e.importance!=CALENDAR_IMPORTANCE_HIGH)
            continue;
         if(s!="")
            s+=",";
         s+="{\"n\":\""+Propre(e.name)+"\",\"m\":\""+monnaies[k]+"\",\"t\":"+IntegerToString((long)v[j].time-decalage)+",\"h\":"+(e.time_mode==CALENDAR_TIMEMODE_DATETIME ? "true" : "false")+"}";
         nombre++;
        }
     }
   // Rien du tout sur trois jours pour quatre monnaies : un week-end, ou un calendrier en panne
   if(total>0 || calendrierOk)
      annonces="["+s+"]";
   return(annonces);
  }

string Etat()
  {
   string s="";
   for(int i=0; i<ArraySize(noms); i++)
     {
      MqlTick k;
      if(!SymbolInfoTick(noms[i],k))
         continue;
      int d=(int)SymbolInfoInteger(noms[i],SYMBOL_DIGITS);
      if(s!="")
         s+=",";
      s+="{\"s\":\""+Propre(noms[i])+"\",\"d\":"+IntegerToString(d)+",\"bid\":"+DoubleToString(k.bid,d)+",\"ask\":"+DoubleToString(k.ask,d)+",\"a\":\""+Verifier(i,true)+"\",\"v\":\""+Verifier(i,false)+"\",\"sa\":"+DoubleToString(StopPlan(i,true),d)+",\"sv\":"+DoubleToString(StopPlan(i,false),d)+"}";
     }
   string debut="{\"v\":4,\"c\":\""+Courtier()+"\",\"fermetures\":["+Fermetures()+"],\"reel\":";
   return(debut+(CompteReel() ? "true" : "false")+",\"blocage\":\""+Propre(Blocage())+"\",\"monnaie\":\""+Propre(AccountInfoString(ACCOUNT_CURRENCY))+"\",\"solde\":"+DoubleToString(AccountInfoDouble(ACCOUNT_EQUITY),2)+",\"risque\":"+DoubleToString(RisquePourcent,2)+",\"gain\":"+DoubleToString(GainMinimum,2)+",\"pause\":\""+Propre(Pause())+"\",\"pas\":"+(DansHoraires() ? "3" : "20")+",\"symboles\":["+s+"],\"annonces\":"+Annonces()+",\"resultats\":["+resultats+"]}");
  }

void Echanger()
  {
   dernierEchange=TimeLocal();
   if(StringLen(CodeLiaison)<20)
     {
      message="Collez le code de liaison dans CodeLiaison";
      return;
     }
   char envoi[];
   char recu[];
   string entetes;
   string corps=Etat();
   int n=StringToCharArray(corps,envoi,0,WHOLE_ARRAY,CP_UTF8);
   ArrayResize(envoi,n-1); // sans le zero final
   ResetLastError();
   int code=WebRequest("POST",AdresseSite+"/api/mt5/echange","Content-Type: application/json\r\nAuthorization: Bearer "+CodeLiaison+"\r\n",5000,envoi,recu,entetes);
   if(code==-1)
     {
      message="Site injoignable (erreur "+IntegerToString(GetLastError())+"). Autorisez l'adresse : Outils, Options, Expert Advisors, WebRequest";
      return;
     }
   if(code!=200)
     {
      message=(code==401 ? "Code de liaison refuse : creez-en un nouveau dans l'application" : "Le site repond "+IntegerToString(code));
      return;
     }
   resultats="";
   message="Relie a l'application";
   string reponse=CharArrayToString(recu,0,WHOLE_ARRAY,CP_UTF8);
   string lignes[];
   string champs[];
   ArrayResize(suivis,0);
   // SUIVRE|position,position
   int nb=StringSplit(reponse,'\n',lignes);
   if(nb>1 && StringSplit(lignes[1],'|',champs)==2 && champs[0]=="SUIVRE")
     {
      string t[];
      int m=StringSplit(champs[1],',',t);
      ArrayResize(suivis,m);
      for(int i=0; i<m; i++)
         suivis[i]=(ulong)StringToInteger(t[i]);
     }
   // ORDRE|id|symbole|achat ou vente|stop
   if(nb>0 && StringSplit(lignes[0],'|',champs)>=5 && champs[0]=="ORDRE")
     {
      Executer(champs[1],champs[2],champs[3]=="achat",StringToDouble(champs[4]));
      dernierEchange=0; // renvoie le compte rendu au prochain passage
     }
   // PHOTO|id|symbole|unite de temps
   for(int i=1; i<nb; i++)
      if(StringSplit(lignes[i],'|',champs)==4 && champs[0]=="PHOTO")
         PreparerPhoto(champs[1],champs[2],champs[3]);
  }

//+------------------------------------------------------------------+
//| Photo du graphique, demandee par l'application                   |
//+------------------------------------------------------------------+
bool LirePeriode(string t,ENUM_TIMEFRAMES &p)
  {
   if(t=="M1")
      p=PERIOD_M1;
   else if(t=="M3")
      p=PERIOD_M3;
   else if(t=="M5")
      p=PERIOD_M5;
   else if(t=="M15")
      p=PERIOD_M15;
   else if(t=="M30")
      p=PERIOD_M30;
   else if(t=="H1")
      p=PERIOD_H1;
   else if(t=="H2")
      p=PERIOD_H2;
   else if(t=="H4")
      p=PERIOD_H4;
   else if(t=="D1")
      p=PERIOD_D1;
   else if(t=="W1")
      p=PERIOD_W1;
   else
      return(false);
   return(true);
  }

void PreparerPhoto(string id,string symbole,string unite)
  {
   FinirPhoto();
   photoId=id;
   photoSymbole=symbole;
   bool connu=false;
   for(int j=0; j<ArraySize(noms); j++)
      if(noms[j]==symbole)
         connu=true;
   if(!connu || !LirePeriode(unite,photoPeriode))
     {
      EnvoyerErreur("Symbole ou unite de temps inconnu");
      return;
     }
   // Un graphique deja ouvert, avec vos indicateurs et vos traces, passe en premier
   long g=ChartFirst();
   while(g>=0)
     {
      if(ChartSymbol(g)==photoSymbole && ChartPeriod(g)==photoPeriode)
        {
         Photographier(g);
         return;
        }
      g=ChartNext(g);
     }
   // Sinon un graphique est ouvert le temps de la photo, avec les bandes et le RSI du plan
   photoGraphique=ChartOpen(photoSymbole,photoPeriode);
   if(photoGraphique<=0)
     {
      EnvoyerErreur("MT5 n'a pas pu ouvrir le graphique");
      return;
     }
   ChartSetInteger(photoGraphique,CHART_MODE,CHART_CANDLES);
   ChartSetInteger(photoGraphique,CHART_AUTOSCROLL,true);
   ChartSetInteger(photoGraphique,CHART_SHIFT,true);
   ChartSetInteger(photoGraphique,CHART_SHOW_GRID,false);
   ChartSetInteger(photoGraphique,CHART_SCALE,3);
   photoBandes=iBands(photoSymbole,photoPeriode,PeriodeBandes,0,EcartBandes,PRICE_CLOSE);
   photoRsi=iRSI(photoSymbole,photoPeriode,PeriodeRSI,PRICE_CLOSE);
   ChartIndicatorAdd(photoGraphique,0,photoBandes);
   ChartIndicatorAdd(photoGraphique,1,photoRsi);
   ChartRedraw(photoGraphique);
   photoAttente=0;
  }

// Laisse au graphique le temps de charger ses bougies, 15 secondes au plus
void ContinuerPhoto()
  {
   photoAttente++;
   bool pret=(BarsCalculated(photoBandes)>PeriodeBandes && BarsCalculated(photoRsi)>PeriodeRSI);
   if(!pret && photoAttente<5)
      return;
   if(!pret)
      EnvoyerErreur("MT5 n'a pas fini de charger ce graphique. Reessayez");
   else
      Photographier(photoGraphique);
  }

void Photographier(long g)
  {
   char image[];
   Comment(""); // le texte du programme ne doit pas etre sur la photo
   ChartRedraw(g);
   Sleep(300);
   FileDelete(FICHIER_PHOTO);
   bool ok=ChartScreenShot(g,FICHIER_PHOTO,1280,720,ALIGN_RIGHT);
   int taille=0;
   for(int i=0; ok && i<15 && taille<1000; i++)
     {
      Sleep(200);
      int f=FileOpen(FICHIER_PHOTO,FILE_READ|FILE_BIN);
      if(f==INVALID_HANDLE)
         continue;
      taille=(int)FileReadArray(f,image);
      FileClose(f);
     }
   FileDelete(FICHIER_PHOTO);
   if(taille<1000)
     {
      EnvoyerErreur("MT5 n'a pas pu photographier le graphique");
      return;
     }
   Transmettre("image/png",image);
  }

void EnvoyerErreur(string texte)
  {
   char envoi[];
   int n=StringToCharArray(texte,envoi,0,WHOLE_ARRAY,CP_UTF8);
   ArrayResize(envoi,n-1);
   Print("Journal, photo : ",texte);
   Transmettre("text/plain",envoi);
  }

void Transmettre(string type,char &envoi[])
  {
   char recu[];
   string entetes;
   int code=WebRequest("POST",AdresseSite+"/api/mt5/image","Content-Type: "+type+"\r\nAuthorization: Bearer "+CodeLiaison+"\r\nX-Photo: "+photoId+"\r\n",15000,envoi,recu,entetes);
   if(code!=200)
      Print("Journal, photo : le site repond ",IntegerToString(code));
   FinirPhoto();
  }

void FinirPhoto()
  {
   photoId="";
   if(photoGraphique>0)
      ChartClose(photoGraphique);
   if(photoBandes!=INVALID_HANDLE)
      IndicatorRelease(photoBandes);
   if(photoRsi!=INVALID_HANDLE)
      IndicatorRelease(photoRsi);
   photoGraphique=0;
   photoBandes=INVALID_HANDLE;
   photoRsi=INVALID_HANDLE;
  }


void Rendre(string id,bool ok,string texte,double lots,double prix,double stop,double objectif,int d,ulong position)
  {
   if(resultats!="")
      resultats+=",";
   resultats+="{\"id\":\""+Propre(id)+"\",\"ok\":"+(ok ? "true" : "false")+",\"m\":\""+Propre(texte)+"\",\"lots\":"+DoubleToString(lots,2)+",\"prix\":"+DoubleToString(prix,d)+",\"stop\":"+DoubleToString(stop,d)+",\"objectif\":"+DoubleToString(objectif,d)+",\"ticket\":\""+IntegerToString((long)position)+"\"}";
   Print("Journal : ",texte);
  }

void Refuser(string id,string texte)
  {
   Rendre(id,false,texte,0,0,0,0,2,0);
  }

//+------------------------------------------------------------------+
//| Execution                                                        |
//+------------------------------------------------------------------+
void Executer(string id,string symbole,bool achat,double stop)
  {
   int i=-1;
   for(int j=0; j<ArraySize(noms); j++)
      if(noms[j]==symbole)
         i=j;
   string raison=Blocage();
   if(i<0)
      raison="Symbole inconnu";
   if(raison!="")
     {
      Refuser(id,raison);
      return;
     }
   // Le plan est verifie une nouvelle fois, au moment de l'ordre
   if(Verifier(i,achat)!=ToutBon())
     {
      Refuser(id,"Le plan n'est plus respecte");
      return;
     }
   int d=(int)SymbolInfoInteger(symbole,SYMBOL_DIGITS);
   double point=SymbolInfoDouble(symbole,SYMBOL_POINT);
   MqlTick k;
   if(!SymbolInfoTick(symbole,k))
     {
      Refuser(id,"Prix indisponible");
      return;
     }
   double prix=achat ? k.ask : k.bid;
   stop=NormalizeDouble(stop,d);
   double distance=achat ? prix-stop : stop-prix;
   double minimum=(double)SymbolInfoInteger(symbole,SYMBOL_TRADE_STOPS_LEVEL)*point+(k.ask-k.bid);
   if(stop<=0 || distance<=minimum)
     {
      Refuser(id,"Stop du mauvais cote ou trop proche du prix");
      return;
     }
   double pas=SymbolInfoDouble(symbole,SYMBOL_TRADE_TICK_SIZE);
   double objectif=achat ? prix+distance*GainMinimum : prix-distance*GainMinimum;
   if(pas>0)
      objectif=(achat ? MathCeil(objectif/pas-0.000001) : MathFloor(objectif/pas+0.000001))*pas;
   objectif=NormalizeDouble(objectif,d);
   // Taille : la perte au stop ne depasse pas le risque choisi
   ENUM_ORDER_TYPE type=achat ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   double perte=0;
   if(!OrderCalcProfit(type,symbole,1.0,prix,stop,perte) || perte>=0)
     {
      Refuser(id,"Calcul du risque impossible");
      return;
     }
   double capital=MathMin(AccountInfoDouble(ACCOUNT_BALANCE),AccountInfoDouble(ACCOUNT_EQUITY));
   double pasLot=SymbolInfoDouble(symbole,SYMBOL_VOLUME_STEP);
   double minLot=SymbolInfoDouble(symbole,SYMBOL_VOLUME_MIN);
   double maxLot=SymbolInfoDouble(symbole,SYMBOL_VOLUME_MAX);
   if(pasLot<=0)
     {
      Refuser(id,"Taille de lot inconnue");
      return;
     }
   double lots=MathFloor(capital*RisquePourcent/100.0/(-perte)/pasLot+0.000001)*pasLot;
   lots=NormalizeDouble(MathMin(lots,maxLot),2);
   if(lots<minLot)
     {
      Refuser(id,"Le plus petit lot depasse deja votre risque avec ce stop");
      return;
     }
   double marge=0;
   if(!OrderCalcMargin(type,symbole,lots,prix,marge) || marge>AccountInfoDouble(ACCOUNT_MARGIN_FREE))
     {
      Refuser(id,"Marge insuffisante");
      return;
     }
   trade.SetTypeFillingBySymbol(symbole);
   bool ok=trade.PositionOpen(symbole,type,lots,prix,stop,objectif,"Journal de trading");
   uint code=trade.ResultRetcode();
   if(ok && (code==TRADE_RETCODE_DONE || code==TRADE_RETCODE_DONE_PARTIAL || code==TRADE_RETCODE_PLACED))
     {
      ulong position=trade.ResultOrder();
      if(HistoryDealSelect(trade.ResultDeal()))
         position=(ulong)HistoryDealGetInteger(trade.ResultDeal(),DEAL_POSITION_ID);
      Rendre(id,true,"Trade ouvert",trade.ResultVolume(),trade.ResultPrice()>0 ? trade.ResultPrice() : prix,stop,objectif,d,position);
     }
   else
      if(code==TRADE_RETCODE_TIMEOUT || code==TRADE_RETCODE_CONNECTION)
         Refuser(id,"Reponse du courtier incertaine : verifiez vos positions dans MT5");
      else
         Refuser(id,"Le courtier a refuse : "+trade.ResultRetcodeDescription());
  }

//+------------------------------------------------------------------+
//| Gardien : trades passes a la main, hors de l'application         |
//+------------------------------------------------------------------+
void OnTradeTransaction(const MqlTradeTransaction &trans,const MqlTradeRequest &request,const MqlTradeResult &result)
  {
   if(!GardienActif || trans.type!=TRADE_TRANSACTION_DEAL_ADD || !HistoryDealSelect(trans.deal))
      return;
   if(HistoryDealGetInteger(trans.deal,DEAL_ENTRY)!=DEAL_ENTRY_IN || HistoryDealGetInteger(trans.deal,DEAL_MAGIC)==MAGIQUE)
      return;
   // Seulement les trades manuels (ordinateur, telephone, web) qui viennent de s'ouvrir
   long origine=HistoryDealGetInteger(trans.deal,DEAL_REASON);
   if(origine!=DEAL_REASON_CLIENT && origine!=DEAL_REASON_MOBILE && origine!=DEAL_REASON_WEB)
      return;
   if(TimeTradeServer()-(datetime)HistoryDealGetInteger(trans.deal,DEAL_TIME)>60)
      return;
   int n=ArraySize(aControler);
   ArrayResize(aControler,n+1);
   aControler[n]=(ulong)HistoryDealGetInteger(trans.deal,DEAL_POSITION_ID);
   Garder();
  }

void Garder()
  {
   int n=ArraySize(aControler);
   if(n==0)
      return;
   for(int j=0; j<n; j++)
      Controler(aControler[j]);
   ArrayResize(aControler,0);
  }

void Controler(ulong ticket)
  {
   if(!PositionSelectByTicket(ticket) || (CompteReel() && !AutoriserCompteReel))
      return;
   if(AccountInfoInteger(ACCOUNT_MARGIN_MODE)!=ACCOUNT_MARGIN_MODE_RETAIL_HEDGING)
     {
      Alert("Journal : le gardien demande un compte de type hedging. Trade non controle.");
      return;
     }
   string s=PositionGetString(POSITION_SYMBOL);
   bool achat=(PositionGetInteger(POSITION_TYPE)==POSITION_TYPE_BUY);
   string raison="symbole hors du plan";
   for(int i=0; i<ArraySize(noms); i++)
      if(noms[i]==s)
        {
         // Pour les limites, le trade lui-meme ne compte pas
         raison=(StringSubstr(Verifier(i,achat),0,REGLES-1)==StringSubstr(ToutBon(),0,REGLES-1) && PlaceLibre(s,ticket) && Pause()=="") ? "" : "plan non respecte";
        }
   if(!PositionSelectByTicket(ticket))
      return;
   if(raison=="" && PositionGetDouble(POSITION_SL)<=0)
      raison="pas de stop";
   if(raison=="")
      return;
   if(trade.PositionClose(ticket))
      Alert("Journal : trade "+s+" ferme par le gardien ("+raison+").");
   else
      Alert("Journal : le gardien n'a pas pu fermer "+s+" ("+raison+"). Verifiez vos positions.");
  }

void Afficher()
  {
   string b=Blocage();
   Comment("Journal de trading\n"+message+"\n"+(CompteReel() ? "COMPTE REEL" : "Compte demo")+", risque "+DoubleToString(RisquePourcent,2)+" % par trade\n"+(b=="" ? "Ordres autorises" : "Ordres bloques : "+b)+(Pause()=="" ? "" : "\nPAUSE : "+Pause())+"\nGardien : "+(GardienActif ? "actif" : "inactif"));
  }
//+------------------------------------------------------------------+
