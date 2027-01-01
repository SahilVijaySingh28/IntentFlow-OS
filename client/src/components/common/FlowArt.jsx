import { ChartNoAxesColumn, Package, ShoppingCart, UsersRound } from 'lucide-react'

function Module({ x, y, icon: Icon }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cy="27" rx="58" ry="26" fill="#05644d" opacity=".22" filter="url(#soft)" />
      <rect
        x="-46"
        y="-46"
        width="92"
        height="92"
        rx="21"
        transform="matrix(.86 .5 -.86 .5 0 12)"
        fill="#8ebfaf"
      />
      <path d="M-68 0v12h136V0Z" fill="url(#rim)" />
      <rect
        x="-46"
        y="-46"
        width="92"
        height="92"
        rx="21"
        transform="matrix(.86 .5 -.86 .5 0 10)"
        fill="url(#rim)"
      />
      <rect
        x="-46"
        y="-46"
        width="92"
        height="92"
        rx="21"
        transform="matrix(.86 .5 -.86 .5 0 0)"
        fill="url(#porcelain)"
        stroke="#fff"
        strokeWidth="2"
      />
      <g transform="matrix(.92 .47 -.85 .55 0 -1)">
        <Icon x="-22" y="-22" size={44} color="#098167" strokeWidth={2.3} />
      </g>
    </g>
  )
}

export default function FlowArt() {
  return (
    <svg viewBox="0 0 680 436" className="flow-art" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="jade" x2=".88" y2="1">
          <stop stopColor="#50e4ad" />
          <stop offset=".45" stopColor="#0ab088" />
          <stop offset="1" stopColor="#006d5c" />
        </linearGradient>
        <linearGradient id="edge">
          <stop stopColor="#08705b" />
          <stop offset=".45" stopColor="#0eb688" />
          <stop offset=".53" stopColor="#00745c" />
          <stop offset="1" stopColor="#00473d" />
        </linearGradient>
        <linearGradient id="rim">
          <stop stopColor="#c9eddf" />
          <stop offset=".48" stopColor="#effff6" />
          <stop offset=".56" stopColor="#acd6c9" />
          <stop offset="1" stopColor="#dbf9ee" />
        </linearGradient>
        <linearGradient id="porcelain" x2=".7" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#e3f9f3" />
        </linearGradient>
        <filter id="soft" x="-60%" y="-100%" width="220%" height="300%">
          <feGaussianBlur stdDeviation="12" />
        </filter>
        <path
          id="plate"
          d="M-125-12-22-72Q0-85 22-72L125-12Q146 0 125 12L22 72Q0 85-22 72L-125 12Q-146 0-125-12Z"
        />
        <path id="wall" d="M-135.5 0v15q0 6 10.5 12L-22 87Q0 100 22 87L125 27q10.5-6 10.5-12V0Z" />
        <path id="spark" d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9" fill="currentColor" />
      </defs>

      <g stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
        <path
          d="M20 231 319 58Q340 46 361 58L660 231M20 231 319 404Q340 416 361 404L660 231"
          strokeDasharray="4 6"
          opacity=".32"
        />
        <path d="m32 55 616 356M32 411 648 55" opacity=".5" />
        <path d="M207 231H78q-18 0-18-18v-50M473 231h129q18 0 18 18v50" opacity=".55" strokeDasharray="4 5" />
        {[
          [60, 163],
          [620, 299],
          [340, 52],
          [340, 410],
          [211, 159],
          [469, 159],
          [211, 307],
          [469, 307],
        ].map(([x, y]) => (
          <circle key={x + '-' + y} cx={x} cy={y} r="4.5" fill="#effff8" strokeWidth="2.4" />
        ))}
      </g>
      <Module x={135} y={100} icon={Package} />
      <Module x={545} y={100} icon={ChartNoAxesColumn} />
      <Module x={135} y={337} icon={UsersRound} />
      <Module x={545} y={337} icon={ShoppingCart} />

      <g transform="translate(340 278)">
        <use href="#plate" y="26" fill="#00694f" opacity=".27" filter="url(#soft)" />
        <use href="#wall" fill="url(#rim)" stroke="#84c1ae" />
        <use href="#plate" fill="url(#porcelain)" stroke="white" strokeWidth="2" />
        <use href="#plate" transform="scale(.85)" fill="#008e70" opacity=".25" filter="url(#soft)" />
      </g>
      <g transform="translate(340 225)">
        <use href="#wall" fill="url(#jade)" opacity=".43" stroke="#008664" />
        <use href="#plate" fill="#92f5d6" fillOpacity=".65" stroke="#e8fff5" strokeWidth="2" />
        <use href="#plate" transform="scale(.88)" fill="#007758" opacity=".4" filter="url(#soft)" />
      </g>
      <g transform="translate(340 167)">
        <use href="#wall" fill="url(#edge)" stroke="#006352" />
        <use href="#plate" fill="url(#jade)" stroke="#8bffdb" strokeWidth="1.6" />
        <use href="#plate" transform="scale(.92)" stroke="#fff" opacity=".24" />
        <g transform="matrix(3.55 1.95 -3.55 1.95 0 -78)">
          <path fill="white" d="M7 17 13 7h21l-6 10zM7 26l4-7h16l-4 7z" />
          <path fill="#99f6d5" d="M7 33v-5h10l-3 5z" />
        </g>
      </g>
      <use href="#spark" x="226" y="61" />
      <use href="#spark" x="490" y="264" />
      <use href="#spark" x="185" y="256" />
      <use href="#spark" x="447" y="380" />
    </svg>
  )
}
