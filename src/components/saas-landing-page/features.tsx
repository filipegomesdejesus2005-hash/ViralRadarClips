"use client";

import type { ReactNode, SVGProps } from "react";
import {
  SiInstagram,
  SiKick,
  SiTiktok,
  SiTwitch,
  SiYoutube,
} from "react-icons/si";
import { cn } from "@/lib/utils";
import {
  Button,
  Section,
  SectionHeader,
  text,
} from "@/components/saas-landing-page/ui";

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

function EqualizerIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        d="M3.9375 6.75V11.25C3.9375 11.3992 3.87824 11.5423 3.77275 11.6477C3.66726 11.7532 3.52418 11.8125 3.375 11.8125C3.22582 11.8125 3.08274 11.7532 2.97725 11.6477C2.87176 11.5423 2.8125 11.3992 2.8125 11.25V6.75C2.8125 6.60082 2.87176 6.45774 2.97725 6.35225C3.08274 6.24676 3.22582 6.1875 3.375 6.1875C3.52418 6.1875 3.66726 6.24676 3.77275 6.35225C3.87824 6.45774 3.9375 6.60082 3.9375 6.75ZM6.1875 1.6875C6.03832 1.6875 5.89524 1.74676 5.78975 1.85225C5.68426 1.95774 5.625 2.10082 5.625 2.25V15.75C5.625 15.8992 5.68426 16.0423 5.78975 16.1477C5.89524 16.2532 6.03832 16.3125 6.1875 16.3125C6.33668 16.3125 6.47976 16.2532 6.58525 16.1477C6.69074 16.0423 6.75 15.8992 6.75 15.75V2.25C6.75 2.10082 6.69074 1.95774 6.58525 1.85225C6.47976 1.74676 6.33668 1.6875 6.1875 1.6875ZM9 3.9375C8.85082 3.9375 8.70774 3.99676 8.60225 4.10225C8.49676 4.20774 8.4375 4.35082 8.4375 4.5V13.5C8.4375 13.6492 8.49676 13.7923 8.60225 13.8977C8.70774 14.0032 8.85082 14.0625 9 14.0625C9.14918 14.0625 9.29226 14.0032 9.39775 13.8977C9.50324 13.7923 9.5625 13.6492 9.5625 13.5V4.5C9.5625 4.35082 9.50324 4.20774 9.39775 4.10225C9.29226 3.99676 9.14918 3.9375 9 3.9375ZM11.8125 6.1875C11.6633 6.1875 11.5202 6.24676 11.4148 6.35225C11.3093 6.45774 11.25 6.60082 11.25 6.75V11.25C11.25 11.3992 11.3093 11.5423 11.4148 11.6477C11.5202 11.7532 11.6633 11.8125 11.8125 11.8125C11.9617 11.8125 12.1048 11.7532 12.2102 11.6477C12.3157 11.5423 12.375 11.3992 12.375 11.25V6.75C12.375 6.60082 12.3157 6.45774 12.2102 6.35225C12.1048 6.24676 11.9617 6.1875 11.8125 6.1875ZM14.625 5.0625C14.4758 5.0625 14.3327 5.12176 14.2273 5.22725C14.1218 5.33274 14.0625 5.47582 14.0625 5.625V12.375C14.0625 12.5242 14.1218 12.6673 14.2273 12.7727C14.3327 12.8782 14.4758 12.9375 14.625 12.9375C14.7742 12.9375 14.9173 12.8782 15.0227 12.7727C15.1282 12.6673 15.1875 12.5242 15.1875 12.375V5.625C15.1875 5.47582 15.1282 5.33274 15.0227 5.22725C14.9173 5.12176 14.7742 5.0625 14.625 5.0625Z"
        fill="currentColor"
      />
    </svg>
  );
}

function BrainIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        d="M17.4375 8.7188C17.4367 7.97372 17.225 7.24408 16.8268 6.61433C16.4286 5.98457 15.8603 5.48044 15.1875 5.16029V5.06256C15.1868 4.33779 14.9529 3.63248 14.5203 3.05099C14.0876 2.46951 13.4793 2.04274 12.7853 1.83382C12.0913 1.62491 11.3485 1.64496 10.6668 1.891C9.98502 2.13704 9.40061 2.596 8.99998 3.19998C8.59935 2.596 8.01493 2.13704 7.3332 1.891C6.65148 1.64496 5.90865 1.62491 5.21465 1.83382C4.52064 2.04274 3.91232 2.46951 3.47969 3.05099C3.04707 3.63248 2.81313 4.33779 2.81248 5.06256V5.16029C2.13912 5.47957 1.57019 5.98338 1.17181 6.61317C0.77343 7.24297 0.561951 7.97288 0.561951 8.7181C0.561951 9.46332 0.77343 10.1932 1.17181 10.823C1.57019 11.4528 2.13912 11.9566 2.81248 12.2759V12.3751C2.81313 13.0998 3.04707 13.8051 3.47969 14.3866C3.91232 14.9681 4.52064 15.3949 5.21465 15.6038C5.90865 15.8127 6.65148 15.7927 7.3332 15.5466C8.01493 15.3006 8.59935 14.8416 8.99998 14.2376C9.40061 14.8416 9.98502 15.3006 10.6668 15.5466C11.3485 15.7927 12.0913 15.8127 12.7853 15.6038C13.4793 15.3949 14.0876 14.9681 14.5203 14.3866C14.9529 13.8051 15.1868 13.0998 15.1875 12.3751V12.2759C15.8602 11.956 16.4285 11.4521 16.8267 10.8226C17.2249 10.1931 17.4366 9.46368 17.4375 8.7188ZM6.18748 14.6251C5.63268 14.625 5.09746 14.4199 4.68464 14.0493C4.27181 13.6786 4.01048 13.1685 3.95084 12.6169C4.13274 12.6429 4.31624 12.656 4.49998 12.6563H5.06248C5.21166 12.6563 5.35474 12.597 5.46023 12.4916C5.56571 12.3861 5.62498 12.243 5.62498 12.0938C5.62498 11.9446 5.56571 11.8015 5.46023 11.6961C5.35474 11.5906 5.21166 11.5313 5.06248 11.5313H4.49998C3.83592 11.5321 3.193 11.2979 2.68506 10.8701C2.17711 10.4424 1.8369 9.84869 1.72466 9.19419C1.61242 8.53968 1.73538 7.86657 2.07179 7.29403C2.40819 6.72148 2.93634 6.28644 3.56271 6.06591C3.67231 6.02711 3.76719 5.9553 3.8343 5.86036C3.90141 5.76542 3.93746 5.65202 3.93748 5.53576V5.06256C3.93748 4.46582 4.17453 3.89352 4.59649 3.47156C5.01844 3.04961 5.59074 2.81256 6.18748 2.81256C6.78422 2.81256 7.35651 3.04961 7.77847 3.47156C8.20043 3.89352 8.43748 4.46582 8.43748 5.06256V9.86209C7.81979 9.30654 7.01824 8.99944 6.18748 9.00005C6.03829 9.00005 5.89522 9.05932 5.78973 9.16481C5.68424 9.2703 5.62498 9.41337 5.62498 9.56255C5.62498 9.71174 5.68424 9.85481 5.78973 9.9603C5.89522 10.0658 6.03829 10.1251 6.18748 10.1251C6.78422 10.1251 7.35651 10.3621 7.77847 10.7841C8.20043 11.206 8.43748 11.7783 8.43748 12.3751C8.43748 12.9718 8.20043 13.5441 7.77847 13.966C7.35651 14.388 6.78422 14.6251 6.18748 14.6251ZM13.5 11.5313H12.9375C12.7883 11.5313 12.6452 11.5906 12.5397 11.6961C12.4342 11.8015 12.375 11.9446 12.375 12.0938C12.375 12.243 12.4342 12.3861 12.5397 12.4916C12.6452 12.597 12.7883 12.6563 12.9375 12.6563H13.5C13.6837 12.656 13.8672 12.6429 14.0491 12.6169C14.0024 13.0491 13.8315 13.4585 13.557 13.7956C13.2825 14.1327 12.9163 14.3831 12.5026 14.5165C12.0888 14.6499 11.6453 14.6606 11.2256 14.5473C10.806 14.4339 10.4281 14.2015 10.1377 13.878C9.84736 13.5545 9.65692 13.1538 9.58943 12.7243C9.52195 12.2949 9.58031 11.8551 9.75746 11.4581C9.93461 11.0612 10.223 10.724 10.5877 10.4874C10.9524 10.2509 11.3778 10.125 11.8125 10.1251C11.9617 10.1251 12.1047 10.0658 12.2102 9.9603C12.3157 9.85481 12.375 9.71174 12.375 9.56255C12.375 9.41337 12.3157 9.2703 12.2102 9.16481C12.1047 9.05932 11.9617 9.00005 11.8125 9.00005C10.9817 8.99944 10.1802 9.30654 9.56248 9.86209V5.06256C9.56248 4.46582 9.79953 3.89352 10.2215 3.47156C10.6434 3.04961 11.2157 2.81256 11.8125 2.81256C12.4092 2.81256 12.9815 3.04961 13.4035 3.47156C13.8254 3.89352 14.0625 4.46582 14.0625 5.06256V5.53576C14.0625 5.65202 14.0985 5.76542 14.1657 5.86036C14.2328 5.9553 14.3276 6.02711 14.4372 6.06591C15.0636 6.28644 15.5918 6.72148 15.9282 7.29403C16.2646 7.86657 16.3875 8.53968 16.2753 9.19419C16.1631 9.84869 15.8228 10.4424 15.3149 10.8701C14.807 11.2979 14.164 11.5321 13.5 11.5313Z"
        fill="currentColor"
      />
    </svg>
  );
}

function QuillIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        d="M17.4375 6.51666C17.4379 6.36887 17.409 6.22245 17.3524 6.08593C17.2958 5.94941 17.2126 5.82551 17.1077 5.72142L12.2786 0.891656C12.1742 0.787163 12.0501 0.704273 11.9136 0.647721C11.7771 0.591168 11.6308 0.562061 11.4831 0.562061C11.3353 0.562061 11.189 0.591168 11.0525 0.647721C10.916 0.704273 10.7919 0.787163 10.6875 0.891656L8.68849 2.89064L4.61037 4.42134C4.42502 4.49046 4.26109 4.60706 4.13498 4.75946C4.00887 4.91185 3.925 5.0947 3.89177 5.2897L2.25771 15.0948C2.24423 15.1754 2.24847 15.258 2.27013 15.3367C2.2918 15.4155 2.33038 15.4887 2.38318 15.551C2.43598 15.6134 2.50174 15.6635 2.57588 15.6979C2.65002 15.7323 2.73076 15.7501 2.81248 15.7501C2.84357 15.75 2.8746 15.7474 2.90529 15.7424L12.7097 14.1083C12.9044 14.0758 13.0872 13.9926 13.2396 13.8671C13.3921 13.7416 13.5088 13.5781 13.578 13.3932L15.1087 9.31509L17.1077 7.31259C17.2127 7.2084 17.2959 7.08438 17.3525 6.94774C17.4091 6.81109 17.438 6.66456 17.4375 6.51666ZM12.5247 12.9988L4.45216 14.3438L7.78287 11.0131C8.19887 11.238 8.6819 11.3056 9.14363 11.2035C9.60537 11.1015 10.015 10.8367 10.2975 10.4576C10.5801 10.0784 10.7167 9.61021 10.6825 9.13858C10.6483 8.66695 10.4454 8.22341 10.111 7.88904C9.77666 7.55467 9.33312 7.35181 8.86149 7.31757C8.38986 7.28333 7.92166 7.41998 7.54249 7.70254C7.16333 7.98511 6.89854 8.3947 6.79652 8.85644C6.69451 9.31817 6.7621 9.8012 6.98693 10.2172L3.65623 13.5493L5.0013 5.47463L8.85935 4.0283L13.9711 9.14072L12.5247 12.9988ZM7.87498 9.28134C7.87498 9.11447 7.92446 8.95134 8.01717 8.81258C8.10989 8.67383 8.24166 8.56568 8.39584 8.50182C8.55001 8.43796 8.71966 8.42125 8.88333 8.45381C9.047 8.48636 9.19735 8.56672 9.31535 8.68472C9.43335 8.80272 9.51371 8.95307 9.54626 9.11674C9.57882 9.28041 9.56211 9.45006 9.49825 9.60423C9.43439 9.75841 9.32624 9.89018 9.18749 9.9829C9.04873 10.0756 8.8856 10.1251 8.71873 10.1251C8.49495 10.1251 8.28034 10.0362 8.1221 9.87797C7.96387 9.71973 7.87498 9.50512 7.87498 9.28134ZM14.625 8.20416L9.79521 3.37509L11.4827 1.68759L16.3125 6.51666L14.625 8.20416Z"
        fill="currentColor"
      />
    </svg>
  );
}

function DocIcon({ size = 18, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        d="M6.1875 6.75C6.1875 6.60082 6.24676 6.45774 6.35225 6.35225C6.45774 6.24676 6.60082 6.1875 6.75 6.1875H11.25C11.3992 6.1875 11.5423 6.24676 11.6477 6.35225C11.7532 6.45774 11.8125 6.60082 11.8125 6.75C11.8125 6.89918 11.7532 7.04226 11.6477 7.14775C11.5423 7.25324 11.3992 7.3125 11.25 7.3125H6.75C6.60082 7.3125 6.45774 7.25324 6.35225 7.14775C6.24676 7.04226 6.1875 6.89918 6.1875 6.75ZM6.75 9.5625H11.25C11.3992 9.5625 11.5423 9.50324 11.6477 9.39775C11.7532 9.29226 11.8125 9.14918 11.8125 9C11.8125 8.85082 11.7532 8.70774 11.6477 8.60225C11.5423 8.49676 11.3992 8.4375 11.25 8.4375H6.75C6.60082 8.4375 6.45774 8.49676 6.35225 8.60225C6.24676 8.70774 6.1875 8.85082 6.1875 9C6.1875 9.14918 6.24676 9.29226 6.35225 9.39775C6.45774 9.50324 6.60082 9.5625 6.75 9.5625ZM9 10.6875H6.75C6.60082 10.6875 6.45774 10.7468 6.35225 10.8523C6.24676 10.9577 6.1875 11.1008 6.1875 11.25C6.1875 11.3992 6.24676 11.5423 6.35225 11.6477C6.45774 11.7532 6.60082 11.8125 6.75 11.8125H9C9.14918 11.8125 9.29226 11.7532 9.39775 11.6477C9.50324 11.5423 9.5625 11.3992 9.5625 11.25C9.5625 11.1008 9.50324 10.9577 9.39775 10.8523C9.29226 10.7468 9.14918 10.6875 9 10.6875ZM15.75 3.375V11.0173C15.7505 11.1651 15.7216 11.3115 15.665 11.448C15.6083 11.5845 15.5252 11.7084 15.4202 11.8125L11.8125 15.4202C11.7084 15.5252 11.5845 15.6083 11.448 15.665C11.3115 15.7216 11.1651 15.7505 11.0173 15.75H3.375C3.07663 15.75 2.79048 15.6315 2.5795 15.4205C2.36853 15.2095 2.25 14.9234 2.25 14.625V3.375C2.25 3.07663 2.36853 2.79048 2.5795 2.5795C2.79048 2.36853 3.07663 2.25 3.375 2.25H14.625C14.9234 2.25 15.2095 2.36853 15.4205 2.5795C15.6315 2.79048 15.75 3.07663 15.75 3.375ZM3.375 14.625H10.6875V11.25C10.6875 11.1008 10.7468 10.9577 10.8523 10.8523C10.9577 10.7468 11.1008 10.6875 11.25 10.6875H14.625V3.375H3.375V14.625ZM11.8125 11.8125V13.8305L13.8298 11.8125H11.8125Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ExternalLinkIcon({ size = 14, className, ...props }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
      {...props}
    >
      <path
        d="M12.25 5.6875C12.25 5.80353 12.2039 5.91481 12.1219 5.99686C12.0398 6.07891 11.9285 6.125 11.8125 6.125C11.6965 6.125 11.5852 6.07891 11.5031 5.99686C11.4211 5.91481 11.375 5.80353 11.375 5.6875V3.24406L7.74758 6.87203C7.66549 6.95412 7.55414 7.00024 7.43805 7.00024C7.32195 7.00024 7.21061 6.95412 7.12852 6.87203C7.04642 6.78994 7.0003 6.6786 7.0003 6.5625C7.0003 6.4464 7.04642 6.33506 7.12852 6.25297L10.7559 2.625H8.3125C8.19647 2.625 8.08519 2.57891 8.00314 2.49686C7.92109 2.41481 7.875 2.30353 7.875 2.1875C7.875 2.07147 7.92109 1.96019 8.00314 1.87814C8.08519 1.79609 8.19647 1.75 8.3125 1.75H11.8125C11.9285 1.75 12.0398 1.79609 12.1219 1.87814C12.2039 1.96019 12.25 2.07147 12.25 2.1875V5.6875ZM10.0625 7C9.94647 7 9.83519 7.04609 9.75314 7.12814C9.67109 7.21019 9.625 7.32147 9.625 7.4375V11.375H2.625V4.375H6.5625C6.67853 4.375 6.78981 4.32891 6.87186 4.24686C6.95391 4.16481 7 4.05353 7 3.9375C7 3.82147 6.95391 3.71019 6.87186 3.62814C6.78981 3.54609 6.67853 3.5 6.5625 3.5H2.625C2.39294 3.5 2.17038 3.59219 2.00628 3.75628C1.84219 3.92038 1.75 4.14294 1.75 4.375V11.375C1.75 11.6071 1.84219 11.8296 2.00628 11.9937C2.17038 12.1578 2.39294 12.25 2.625 12.25H9.625C9.85706 12.25 10.0796 12.1578 10.2437 11.9937C10.4078 11.8296 10.5 11.6071 10.5 11.375V7.4375C10.5 7.32147 10.4539 7.21019 10.3719 7.12814C10.2898 7.04609 10.1785 7 10.0625 7Z"
        fill="currentColor"
      />
    </svg>
  );
}

function PointingHand({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={cn("size-8", className)}
      aria-hidden
    >
      <path
        d="M11.3 20.4C11 20 10.7 19.3 10.1 18.4C9.8 17.9 8.9 16.9 8.6 16.5C8.4 16.1 8.4 15.9 8.5 15.5C8.6 14.9 9.2 14.4 9.9 14.4C10.4 14.4 10.9 14.8 11.3 15.1C11.5 15.3 11.8 15.7 12 15.9C12.2 16.1 12.2 16.2 12.4 16.4C12.6 16.7 12.7 16.9 12.6 16.5C12.5 16 12.4 15.2 12.2 14.4C12.1 13.8 12 13.7 11.9 13.3C11.8 12.8 11.7 12.5 11.6 12C11.5 11.7 11.4 10.9 11.3 10.5C11.2 10 11.2 9.1 11.6 8.7C11.9 8.4 12.5 8.3 12.9 8.5C13.4 8.8 13.7 9.5 13.8 9.8C14 10.3 14.2 11 14.3 11.8C14.5 12.8 14.8 14.3 14.8 14.6C14.8 14.2 14.7 13.5 14.8 13.1C14.9 12.8 15.1 12.4 15.5 12.3C15.8 12.2 16.1 12.2 16.4 12.2C16.7 12.3 17 12.5 17.2 12.7C17.6 13.3 17.6 14.6 17.6 14.5C17.7 14.1 17.7 13.3 17.9 12.9C18 12.7 18.4 12.5 18.6 12.4C18.9 12.3 19.3 12.3 19.6 12.4C19.8 12.4 20.2 12.7 20.3 12.9C20.5 13.2 20.6 14.2 20.7 14.6C20.7 14.7 20.8 14.2 21 13.9C21.4 13.3 22.8 13.1 22.9 14.5C22.9 15.2 22.9 15.1 22.9 15.6C22.9 16.1 22.9 16.4 22.9 16.8C22.9 17.2 22.8 18.1 22.7 18.5C22.6 18.8 22.3 19.5 22 19.9C22 19.9 20.9 21.1 20.8 21.7C20.7 22.3 20.7 22.3 20.7 22.7C20.7 23.1 20.8 23.6 20.8 23.6C20.8 23.6 20 23.7 19.6 23.6C19.2 23.5 18.7 22.8 18.6 22.5C18.4 22.2 18.1 22.2 17.9 22.5C17.7 22.9 17.2 23.6 16.8 23.6C16.1 23.7 14.7 23.6 13.7 23.6C13.7 23.6 13.9 22.6 13.5 22.2C13.2 21.9 12.7 21.4 12.4 21.1L11.3 20.4Z"
        fill="white"
        stroke="black"
        strokeWidth="0.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19.6 20.7V17.3"
        stroke="black"
        strokeWidth="0.75"
        strokeLinecap="round"
      />
      <path
        d="M17.6 20.7L17.5 17.3"
        stroke="black"
        strokeWidth="0.75"
        strokeLinecap="round"
      />
      <path
        d="M15.6 17.3V20.7"
        stroke="black"
        strokeWidth="0.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function Waveform() {
  const bars = [
    8.3, 23.4, 36.2, 23.4, 5.3, 23.4, 36.2, 23.4, 8.3, 15.8, 30.9, 5.3, 8.3,
    23.4, 36.2, 23.4, 5.3, 23.4, 36.2, 23.4, 8.3, 15.8, 30.9, 5.3, 8.3, 23.4,
    36.2, 23.4, 5.3, 23.4, 36.2, 23.4, 8.3, 15.8, 30.9, 5.3, 8.3, 23.4, 36.2,
    23.4, 5.3, 23.4, 36.2, 23.4, 8.3, 15.8, 30.9, 5.3,
  ];

  return (
    <div
      className="flex h-9 w-4/5 items-center justify-center gap-0.5 overflow-hidden opacity-60"
      style={{
        maskImage:
          "linear-gradient(to right, transparent, black 18%, black 82%, transparent)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent, black 18%, black 82%, transparent)",
      }}
    >
      {bars.map((h, i) => (
        <div
          key={i}
          className="w-px shrink-0 rounded-full bg-white"
          style={{ height: `${h}px` }}
        />
      ))}
    </div>
  );
}

function ShareIcons({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const box = tone === "dark" ? "bg-white/10" : "bg-black/5 dark:bg-white/10";
  const ink =
    tone === "dark" ? "text-white" : "text-neutral-900 dark:text-white";

  return (
    <div className="flex items-center gap-2">
      <div
        className={cn("flex size-6 items-center justify-center rounded", box)}
        title="TikTok"
      >
        <SiTiktok className={cn("size-3.5", ink)} />
      </div>
      <div
        className={cn("flex size-6 items-center justify-center rounded", box)}
        title="Instagram Reels"
      >
        <SiInstagram className="size-3.5 text-[#E4405F]" />
      </div>
      <div
        className={cn("flex size-6 items-center justify-center rounded", box)}
        title="YouTube Shorts"
      >
        <SiYoutube className="size-3.5 text-[#FF0000]" />
      </div>
    </div>
  );
}

function VisualShell({
  src,
  tint,
  children,
  className,
  contentClassName,
}: {
  src: string;
  tint: string;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex h-96 w-full items-center justify-center overflow-hidden rounded-2xl bg-neutral-50 sm:h-120 lg:h-112 xl:h-120",
        className,
      )}
    >
      <img
        src={src}
        alt=""
        className="absolute inset-0 size-full object-cover"
      />
      <div className={cn("absolute inset-0 mix-blend-color", tint)} />
      <div className="absolute inset-0 bg-black/15" />
      <div
        className={cn(
          "relative z-10 flex w-full justify-center",
          contentClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}

function RealtimeVisual() {
  return (
    <VisualShell
      src="https://assets.aceternity.com/screenshots/vertical-bg-1.webp"
      tint="bg-emerald-800/10"
    >
      <div className="flex w-full max-w-sm flex-col gap-3">
        <div className="flex flex-col gap-2.5 bg-white px-4 pt-3 pb-4 dark:bg-neutral-950">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs tracking-tight text-black uppercase dark:text-white">
              Live monitorada
            </span>
            <div className="flex items-center gap-1.5">
              <SiTwitch className="size-4 text-[#9146FF]" />
              <SiKick className="size-4 text-[#22c55e] dark:text-[#53FC18]" />
            </div>
          </div>
          <div className="h-px w-full bg-neutral-200 dark:bg-neutral-800" />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="text-sm text-black dark:text-white">
                Gaules &amp; xQc — pico de hype
              </span>
              <span className="font-mono text-xs tracking-tight text-black/60 uppercase dark:text-white/60">
                [60s sync]
              </span>
            </div>
            <div className="flex items-center gap-2">
              {[1, 2, 3].map((n) => (
                <img
                  key={n}
                  src={`https://assets.aceternity.com/avatars/realistic-${n}.webp`}
                  alt=""
                  className="size-5 object-cover"
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 bg-black px-4 pt-2.5 pb-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs tracking-tight text-white uppercase">
              clipes em alta
            </span>
            <div className="flex items-center gap-2 bg-white/10 px-2.5 py-1.5">
              <span className="size-1 rounded-full bg-emerald-400 ring-2 ring-emerald-400/40" />
              <span className="text-xs leading-none text-white">
                Ao vivo...
              </span>
            </div>
          </div>
          <div className="h-px w-full bg-white/20" />
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-white">
            <li>+3.420 views/hora nos últimos 12 min</li>
            <li>Clipe da Kick convertido para MP4</li>
            <li>Pronto para corte vertical 9:16</li>
          </ul>
          <div className="h-px w-full bg-white/20" />
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-white/70">Poste rápido no</span>
            <ShareIcons />
          </div>
        </div>
      </div>
    </VisualShell>
  );
}

function MemoryVisual() {
  const readyCuts = [
    "Corte 9:16 — TikTok",
    "Reel vertical — Instagram",
    "Shorts 9:16 — YouTube",
  ];

  return (
    <VisualShell
      src="https://assets.aceternity.com/screenshots/vertical-bg-2.webp"
      tint="bg-orange-700/10"
      contentClassName="px-8"
    >
      <div className="relative flex w-full max-w-xs flex-col gap-6">
        <div className="relative bg-white p-1.5 dark:bg-neutral-950">
          <div className="grid h-48 grid-cols-2 gap-1">
            <div className="relative h-full overflow-hidden bg-white">
              <img
                src="https://assets.aceternity.com/avatars/realistic-4.webp"
                alt="Webcam detectada por IA"
                className="absolute inset-0 size-full scale-110 object-cover"
              />
              <div className="absolute top-1.5 left-1.5 bg-[#9146FF] px-1.5 py-0.5 shadow-sm">
                <span className="block text-[11px] font-semibold leading-3 tracking-tight text-white">
                  Webcam (IA)
                </span>
              </div>
            </div>
            <div className="relative h-full overflow-hidden bg-white">
              <img
                src="https://assets.aceternity.com/avatars/realistic-5.webp"
                alt="Gameplay enquadrada"
                className="absolute inset-0 size-full scale-110 object-cover"
              />
              <div className="absolute top-1.5 right-1.5 bg-[#22c55e] px-1.5 py-0.5 shadow-sm">
                <span className="block text-[11px] font-semibold leading-3 tracking-tight text-neutral-950">
                  Gameplay 9:16
                </span>
              </div>
            </div>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
            <Waveform />
          </div>
        </div>

        <div className="relative flex flex-col gap-2.5 bg-black px-4 pt-2.5 pb-4">
          <span className="font-mono text-xs tracking-tight text-white uppercase">
            Formatos exportados
          </span>
          <div className="h-px w-full bg-white/20" />
          <div className="flex flex-col gap-1.5">
            {readyCuts.map((cut) => (
              <div
                key={cut}
                className="flex items-center gap-2 text-sm leading-6 text-white"
              >
                <DocIcon className="size-4.5 shrink-0 text-white" />
                <span>{cut}</span>
              </div>
            ))}
          </div>
        </div>

        <PointingHand className="absolute right-8 bottom-7 sm:right-10" />
      </div>
    </VisualShell>
  );
}

function CaptureVisual() {
  return (
    <VisualShell
      src="https://assets.aceternity.com/screenshots/vertical-bg-3.webp"
      tint="bg-violet-800/10"
    >
      <div className="w-full max-w-sm bg-white dark:bg-neutral-950">
        <div className="flex flex-col gap-2.5 px-4 pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-mono text-xs tracking-tight uppercase">
              <span className="text-black dark:text-white">clipe kick</span>
              <span className="text-black dark:text-white">·</span>
              <span className="text-black/50 dark:text-white/50">58 Seg</span>
            </div>
            <ShareIcons tone="light" />
          </div>
          <div className="h-px w-full bg-neutral-200 dark:bg-neutral-800" />
        </div>

        <div className="flex flex-col gap-3 px-4 pt-2.5 pb-4">
          <div className="flex flex-col gap-2.5 bg-black px-4 pt-2.5 pb-4">
            <span className="font-mono text-xs tracking-tight text-white uppercase">
              Canal monitorado
            </span>
            <div className="h-px w-full bg-white/20" />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm leading-4 text-white">xQc</span>
                  <ExternalLinkIcon className="size-3.5 text-white" />
                </div>
                <p className="mt-1 text-xs leading-4 text-white/80">
                  Kick · 9.494 views · 186 views/h
                </p>
              </div>
              <SiKick className="mt-0.5 size-4 shrink-0 text-[#53FC18]" />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-mono text-xs tracking-tight text-black uppercase dark:text-white">
              Fluxo do clipador:
            </span>
            <div className="h-px w-full bg-neutral-200 dark:bg-neutral-800" />
            <div className="flex flex-col gap-2">
              <p className="text-xs leading-4 text-black dark:text-neutral-200">
                1. HLS (.m3u8) da Kick convertido automaticamente para MP4 sem
                perda de qualidade.
              </p>
              <p className="text-xs leading-4 text-black dark:text-neutral-200">
                2. Baixe em 1 clique ou publique em 9:16 direto no TikTok,
                Instagram Reels e YouTube Shorts.
              </p>
              <div className="flex flex-col gap-1.5">
                <div className="h-3.5 w-full max-w-xs bg-neutral-100 dark:bg-neutral-800" />
                <div className="h-3.5 w-full max-w-xs bg-neutral-100 dark:bg-neutral-800" />
                <div className="h-3.5 w-24 bg-neutral-100 dark:bg-neutral-800" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </VisualShell>
  );
}

const columns = [
  {
    label: "Radar em tempo real",
    icon: EqualizerIcon,
    title: "Descubra o hype antes de saturar",
    description:
      "O Viral Radar monitora Twitch e Kick ao mesmo tempo e ordena os clipes por views/hora para você chegar primeiro nos cortes virais.",
    visual: "realtime" as const,
  },
  {
    label: "Editor 9:16 no navegador",
    icon: BrainIcon,
    title: "Webcam e gameplay alinhados com IA",
    description:
      "Transforme clipes horizontais em verticais 9:16 com detecção automática de rosto, sem abrir Premiere ou CapCut para cada corte.",
    visual: "memory" as const,
  },
  {
    label: "Publicação & MP4 imediato",
    icon: QuillIcon,
    title: "Clipes da Twitch e Kick prontos para postar",
    description:
      "Esqueça sites cheios de anúncio ou arquivos .m3u8 quebrados. Baixe o MP4 limpo ou publique direto no TikTok, Instagram Reels e YouTube Shorts.",
    visual: "capture" as const,
  },
];

function ColumnVisual({
  visual,
}: {
  visual: (typeof columns)[number]["visual"];
}) {
  if (visual === "realtime") return <RealtimeVisual />;
  if (visual === "memory") return <MemoryVisual />;
  return <CaptureVisual />;
}

export function Features() {
  return (
    <Section id="features">
      <SectionHeader
        title="Tudo que um clipador precisa — 100% gratuito no Beta"
        description="Acompanhe canais da Twitch e da Kick, filtre os melhores momentos por velocidade de views e publique cortes verticais no TikTok, Instagram Reels e YouTube Shorts."
        action={<Button href="/auth/twitch">Começar grátis</Button>}
      />

      <div className="mt-12 grid grid-cols-1 gap-10 md:mt-16 lg:grid-cols-3 lg:gap-5">
        {columns.map((column) => {
          const Icon = column.icon;
          return (
            <div key={column.label} className="flex flex-col gap-5">
              <ColumnVisual visual={column.visual} />
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <Icon className="size-4 text-[#9146FF]" />
                  {column.label}
                </div>
                <h3 className={text.h3}>{column.title}</h3>
                <p className={text.body}>{column.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}
