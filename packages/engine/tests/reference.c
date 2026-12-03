#include <stdio.h>
#include <stdlib.h>
#include "swephexp.h"

int main(int argc, char **argv) {
  if (argc != 3 && argc != 6 && argc != 7) return 2;
  swe_set_ephe_path(argv[1]);
  double jd = strtod(argv[2], NULL), result[6];
  char error[256];
  double location[3] = {0,0,0}, horizontal[3];
  if (argc >= 6) {
    for (int i=0;i<3;i++) location[i]=strtod(argv[i+3],NULL);
    swe_set_topo(location[0],location[1],location[2]);
  }
  if (argc == 7) {
    double cusps[13],angles[10];
    int status=swe_houses_ex(jd,0,location[1],location[0],'P',cusps,angles);
    printf("%d %.17g %.17g",status,angles[0],angles[1]);
    for(int i=1;i<=12;i++)printf(" %.17g",cusps[i]);
    printf("\n");swe_close();return 0;
  }
  for (int i = 0; i < 10; i++) {
    int flags = swe_calc_ut(jd, i, SEFLG_SWIEPH | SEFLG_SPEED, result, error);
    if (flags < 0 || (flags & 7) != SEFLG_SWIEPH) return 3;
    printf("%.17g %.17g", result[0], result[3]);
    if (argc == 6) {
      flags = swe_calc_ut(jd,i,SEFLG_SWIEPH|SEFLG_SPEED|SEFLG_EQUATORIAL|SEFLG_TOPOCTR,result,error);
      if (flags < 0 || (flags & 7) != SEFLG_SWIEPH) return 3;
      swe_azalt(jd,SE_EQU2HOR,location,0,15,result,horizontal);
      printf(" %.17g %.17g",horizontal[0],horizontal[1]);
    }
    printf("\n");
  }
  swe_close();
  return 0;
}
