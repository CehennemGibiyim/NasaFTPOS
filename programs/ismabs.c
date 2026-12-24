/* McCammon'un Fortran islevlerini cagiran kucuk giris programi (bu uygulama icin yazildi). */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include "f2c.h"
extern doublereal sigism_(real *), totlxs_(real *, real *);
#define EL(X) X(hydro) X(helium) X(carbon) X(nitro) X(oxygen) X(neon) X(sodium) X(magnes) X(alum) X(silicn) X(sulfur) X(chlorn) X(argon) X(calc) X(chrom) X(iron) X(nickel)
#define D(n) extern doublereal n##_(real *);
EL(D)
#define R(n) n##_,
static doublereal (*fn[17])(real *) = {EL(R)};
static const char *nm[17] = {"H","He","C","N","O","Ne","Na","Mg","Al","Si","S","Cl","Ar","Ca","Cr","Fe","Ni"};
/* Morrison ve McCammon (1983) bolluklari, log10, H = 12 */
static real ab[17] = {12.00,11.00,8.65,7.96,8.87,8.14,6.32,7.60,6.49,7.57,7.28,5.28,6.58,6.35,5.69,7.52,6.26};
int main(int argc, char **argv) {
  double e1 = 100, e2 = 10000, nh = 1e21; int n = 25, all = 0, i, j;
  real rel[17];
  for (i = 1; i < argc; i++) {
    char *q = strchr(argv[i], '=');
    if (!strcmp(argv[i], "elements=yes")) { all = 1; continue; }
    if (!q) { printf("Kullanim: ismabs [emin=eV] [emax=eV] [n=satir] [nh=cm^-2] [elements=yes] [Fe=7.52 ...]\n"); return 1; }
    *q++ = 0;
    if (!strcmp(argv[i], "emin")) e1 = atof(q);
    else if (!strcmp(argv[i], "emax")) e2 = atof(q);
    else if (!strcmp(argv[i], "n")) n = atoi(q);
    else if (!strcmp(argv[i], "nh")) nh = atof(q);
    else if (!strcmp(argv[i], "elements")) all = 0;
    else { for (j = 0; j < 17 && strcmp(nm[j], argv[i]); j++); if (j == 17) { printf("Bilinmeyen parametre: %s\n", argv[i]); return 1; } ab[j] = atof(q); }
  }
  if (e1 < 30 || e2 > 10000 || e2 <= e1 || n < 2 || n > 5000) { printf("Enerji 30-10000 eV, satir sayisi 2-5000 olmali.\n"); return 1; }
  for (j = 0; j < 17; j++) rel[j] = ab[j] - ab[0];
  printf("# McCammon ISM sogurma kesitleri. NH = %.3E cm^-2\n# %10s %12s %12s %10s", nh, "E(eV)", "SIGISM", "TOTLXS", "gecirim");
  if (all) for (j = 0; j < 17; j++) printf(" %10s", nm[j]);
  printf("\n");
  for (i = 0; i < n; i++) {
    real e = e1 * pow(e2 / e1, (double)i / (n - 1)); double t;
    if (e < 30) e = 30; if (e > 10000) e = 10000;
    t = totlxs_(&e, rel);
    printf("%12.2f %12.4E %12.4E %10.6f", e, sigism_(&e), t, exp(-nh * t));
    if (all) for (j = 0; j < 17; j++) printf(" %10.3E", fn[j](&e));
    printf("\n");
  }
  return 0;
}
