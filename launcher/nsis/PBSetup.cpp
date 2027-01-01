// Paint only. NSIS owns the buttons, selection state, focus, progress, elevation,
// file operations, cancellation and the final launch. No second installer process.
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <gdiplus.h>
#include <algorithm>
#include <memory>
#include <string>
using namespace Gdiplus;

namespace {
constexpr int width = 780, height = 514, footer = 434;
const Color paper(0xff0b141d), ink(0xfff4f8fb), muted(0xffa9b8c6), sky(0xff38bdf8);
constexpr COLORREF paperRGB = RGB(11,20,29);
enum Part : UINT_PTR { Parent, Page, Next, Back, Cancel, Current, Everyone, Launch, Streaming, Details, Progress };
enum Stage { Welcome, Scope, Copy, Finish };
Stage stage;
float scale;
ULONG_PTR token;
Bitmap *banner;
HWND frame, panel, hover;
HFONT normal;
HBRUSH background;
std::wstring version, streamNote;
bool streamingOffered = false;
constexpr UINT_PTR activityTimer = 54214;
DWORD copyStarted;
BOOL animateCopy = TRUE;
int px(int n) { return int(n * scale + .5f); }

void position(HWND h, int x, int y, int w, int size) {
  SetWindowPos(h, nullptr, px(x), px(y), px(w), px(size), SWP_NOZORDER | SWP_NOACTIVATE);
}

void text(Graphics &g, const wchar_t *s, float x, float y, float w, float h,
          float size, Color color, bool bold=false, bool centered=false) {
  Font font(bold ? L"Segoe UI Semibold" : L"Segoe UI", size, FontStyleRegular, UnitPixel);
  SolidBrush fill(color);
  StringFormat format;
  format.SetFormatFlags(StringFormatFlagsNoWrap);
  format.SetTrimming(StringTrimmingEllipsisCharacter);
  format.SetLineAlignment(StringAlignmentCenter);
  if (centered) format.SetAlignment(StringAlignmentCenter);
  g.DrawString(s, -1, &font, RectF(x,y,w,h), &format, &fill);
}

void box(Graphics &g, float x, float y, float w, float h, float r, Color color, bool outline=false) {
  GraphicsPath shape;
  const float d = r * 2;
  shape.AddArc(x,y,d,d,180,90);
  shape.AddArc(x+w-d,y,d,d,270,90);
  shape.AddArc(x+w-d,y+h-d,d,d,0,90);
  shape.AddArc(x,y+h-d,d,d,90,90);
  shape.CloseFigure();
  SolidBrush fill(color);
  Pen pen(color,1.5f);
  if (outline) g.DrawPath(&pen,&shape);
  else g.FillPath(&fill,&shape);
}

void feature(Graphics &g, int y, bool pad) {
  const auto state = g.Save();
  g.TranslateTransform(42, float(y));
  box(g,0,0,42,42,11,Color(0xff112e42));
  Pen line(sky,2);
  line.SetLineCap(LineCapRound,LineCapRound,DashCapRound);
  if (pad) {
    GraphicsPath shape;
    shape.AddBezier(9,27,9,23,10,13,15,13);
    shape.AddLine(15,13,27,13);
    shape.AddBezier(27,13,32,13,33,23,33,27);
    shape.AddBezier(33,27,33,31,30,31,26,26);
    shape.AddLine(26,26,16,26);
    shape.AddBezier(16,26,12,31,9,31,9,27);
    g.DrawPath(&line,&shape);
    g.DrawLine(&line,14,20,19,20);
    g.DrawLine(&line,16,18,16,22);
    g.DrawEllipse(&line,24,21,1,1);
    g.DrawEllipse(&line,27,18,1,1);
  } else {
    g.DrawEllipse(&line,18,10,6,6);
    g.DrawEllipse(&line,10,25,6,6);
    g.DrawEllipse(&line,26,25,6,6);
    g.DrawLine(&line,21,16,21,21);
    g.DrawLine(&line,21,21,14,25);
    g.DrawLine(&line,21,21,28,25);
  }
  text(g,pad ? L"Controller support" : L"Virtual LAN",54,-3,626,23,16,ink,true);
  text(g,pad ? L"Use your phone as a gamepad with ViGEmBus." :
       L"Play LAN games over the internet with friends using NetBird.",54,20,626,23,14,muted);
  g.Restore(state);
}

void page(Graphics &g) {
  g.Clear(paper);
  g.SetInterpolationMode(InterpolationModeHighQualityBicubic);
  g.SetPixelOffsetMode(PixelOffsetModeHalf);
  g.DrawImage(banner,0,0,width,176);
  text(g,version.c_str(),42,115,360,22,13,Color(0xffc6deed));
  if (stage == Welcome && !streamingOffered) {
    feature(g,296,true);
    feature(g,356,false);
  }
}

void button(Graphics &g, HWND h, Part part, float w, float size) {
  g.Clear(paper);
  if (part==Progress) {
    // NSIS and the archive plug-in reuse the same control. Both report
    // 100% before setup is complete. Only the Finish page indicates success.
    const DWORD elapsed = GetTickCount() - copyStarted;
    const float track = w - 78;
    const float segment = track * .22f;
    const float phase = (elapsed % 2400) / 1200.f;
    const float at = animateCopy ? (phase <= 1.f ? phase : 2.f - phase) : .5f;
    box(g,0,8,track,9,4.5f,Color(0xff203444));
    box(g,at*(track-segment),8,segment,9,4.5f,sky);
    const DWORD seconds = elapsed / 1000;
    const auto clock = std::to_wstring(seconds / 60) + (seconds % 60 < 10 ? L":0" : L":") +
                       std::to_wstring(seconds % 60);
    text(g,clock.c_str(),w-68,0,68,24,16,sky,true,true);
    return;
  }
  const bool active = IsWindowEnabled(h);
  const bool hot = active && hover == h;
  const bool pressed = (SendMessage(h,BM_GETSTATE,0,0) & BST_PUSHED) != 0;
  const bool selected = SendMessage(h,BM_GETCHECK,0,0) == BST_CHECKED;
  const bool focus = GetFocus()==h && !(SendMessage(h,WM_QUERYUISTATE,0,0) & UISF_HIDEFOCUS);
  const Color label = active ? ink : Color(0xff8195a6);
  if (part == Current || part == Everyone || part == Launch || part == Streaming) {
    const bool run = part == Launch || part == Streaming;
    box(g,2,2,w-4,size-4,10,Color(selected ? 0xff102e43 : hot ? 0xff193247 : 0xff11202e));
    box(g,2,2,w-4,size-4,10,selected ? sky : Color(0xff254055),true);
    const float mid = size/2;
    Pen ring(selected ? sky : muted,2);
    if (run) {
      box(g,21,mid-9,18,18,4,selected ? sky : muted,!selected);
      if (selected) {
        Pen tick(paper,2.3f);
        g.DrawLine(&tick,25.f,mid,29.f,mid+4);
        g.DrawLine(&tick,29.f,mid+4,35.f,mid-4);
      }
      if (part==Streaming) {
        text(g,L"Include Remote Play",54,12,w-72,23,17,label,true);
        text(g,L"Downloads Nightjar and the Rubylight service with display and controller drivers.",54,39,w-72,21,14,muted);
        text(g,L"Up to 130 MB. Windows will ask for administrator approval.",54,61,w-72,21,14,muted);
      } else text(g,L"Open PlayBound when setup closes",54,0,w-72,size,16,label,true);
    } else {
      g.DrawEllipse(&ring,21.f,mid-9,18.f,18.f);
      SolidBrush dot(sky);
      if (selected) g.FillEllipse(&dot,26.f,mid-4,8.f,8.f);
      text(g,part==Current ? L"Just me" : L"Everyone on this PC",54,9,w-72,22,16,label,true);
      text(g,part==Current ? L"Install for your Windows account only." :
           active ? L"Install for all Windows accounts. Requires administrator access." :
                    L"Administrator access is required.",54,31,w-72,22,14,muted);
    }
  } else {
    const bool primary = part == Next;
    if (primary || hot || part == Back || part == Details)
      box(g,2,2,w-4,size-4,9,Color(!active ? 0xff1a2d3c : primary ?
          (pressed ? 0xff0ea5e9 : hot ? 0xff7dd3fc : 0xff38bdf8) : hot ? 0xff264157 : 0xff192c3d));
    wchar_t caption[120]{};
    GetWindowTextW(h,caption,120);
    std::wstring s(caption);
    s.erase(std::remove(s.begin(),s.end(),L'&'),s.end());
    if (!s.empty() && s.back()=='>') s.pop_back();
    if (!s.empty() && s.front()=='<') s.erase(0,1);
    text(g,s.c_str(),4,0,w-8,size,15,primary && active ? paper : label,true,true);
  }
  if (focus) box(g,5,5,w-10,size-10,7,part==Next ? paper : ink,true);
}

// Draw into a local back buffer. The existing HWNDs still handle keyboard,
// mouse, screen reader and focus behavior, including the elevation flow.
void paint(HWND h, HDC dc, Part part) {
  RECT r{};
  GetClientRect(h,&r);
  if (!r.right || !r.bottom) return;
  HDC mem = CreateCompatibleDC(dc);
  HBITMAP bmp = CreateCompatibleBitmap(dc,r.right,r.bottom);
  HGDIOBJ old = SelectObject(mem,bmp);
  {
    Graphics g(mem);
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    g.SetTextRenderingHint(TextRenderingHintClearTypeGridFit);
    g.ScaleTransform(scale,scale);
    if (part==Parent) {
      g.Clear(paper);
      Pen hairline(Color(0xff203444));
      g.DrawLine(&hairline,0,footer,width,footer);
    } else if (part==Page) page(g);
    else button(g,h,part,r.right/scale,r.bottom/scale);
  }
  BitBlt(dc,0,0,r.right,r.bottom,mem,0,0,SRCCOPY);
  SelectObject(mem,old);
  DeleteObject(bmp);
  DeleteDC(mem);
}

LRESULT CALLBACK draw(HWND h, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR data) {
  const auto part = Part(id);
  if (part == Page && msg == WM_WINDOWPOSCHANGING) {
    auto p = reinterpret_cast<WINDOWPOS*>(lp);
    p->x=0; p->y=0; p->cx=px(width); p->cy=px(footer);
  }
  if (part == Page && msg == WM_CTLCOLORSTATIC) {
    HDC dc = HDC(wp);
    SetBkMode(dc,TRANSPARENT);
    SetTextColor(dc,GetDlgCtrlID(HWND(lp))==5101 ? RGB(244,248,251) : RGB(182,203,219));
    return LRESULT(background);
  }
  if (msg == WM_ERASEBKGND) return 1;
  if (msg == WM_PAINT) {
    PAINTSTRUCT ps{};
    HDC dc = BeginPaint(h,&ps);
    paint(h,dc,part);
    EndPaint(h,&ps);
    return 0;
  }
  if (msg == WM_PRINTCLIENT && wp) { paint(h,HDC(wp),part); return 0; }
  if (msg == WM_NCDESTROY) {
    if (part==Progress) KillTimer(h,activityTimer);
    if (hover==h) hover=nullptr;
    RemoveWindowSubclass(h,draw,id);
    if (part == Parent) {
      delete banner;
      DeleteObject(normal);
      DeleteObject(HFONT(data));
      DeleteObject(background);
      GdiplusShutdown(token);
    }
  }
  if (part >= Next) {
    if (part==Progress && msg==WM_TIMER && wp==activityTimer) {
      InvalidateRect(h,nullptr,FALSE);
      return 0;
    }
    if (msg == WM_MOUSEMOVE && hover!=h) {
      TRACKMOUSEEVENT track{sizeof(track),TME_LEAVE,h,0};
      TrackMouseEvent(&track);
      hover=h;
      InvalidateRect(h,nullptr,FALSE);
    } else if (msg==WM_MOUSELEAVE) {
      if (hover==h) hover=nullptr;
      InvalidateRect(h,nullptr,FALSE);
    } else if (msg==BM_SETCHECK || msg==BM_SETSTATE || msg==WM_ENABLE ||
               msg==WM_SETFOCUS || msg==WM_KILLFOCUS || msg==WM_SETTEXT || msg==WM_UPDATEUISTATE) {
      InvalidateRect(h,nullptr,FALSE);
    }
  }
  return DefSubclassProc(h,msg,wp,lp);
}

HFONT titleFont;
HFONT font(int n, int weight) {
  return CreateFontW(-px(n),0,0,0,weight,FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,
                     CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,DEFAULT_PITCH,L"Segoe UI");
}
void label(const wchar_t *title, const wchar_t *subtitle) {
  for (int i=0;i<(*subtitle ? 2 : 1);++i) {
    HWND h = CreateWindowW(L"STATIC",i ? subtitle : title,WS_CHILD|WS_VISIBLE|SS_NOPREFIX,
        px(42),px(i ? 244 : 199),px(696),px(i ? 26 : 44),panel,HMENU(5101+i),nullptr,nullptr);
    SendMessage(h,WM_SETFONT,WPARAM(i ? normal : titleFont),FALSE);
  }
}

void control(HWND h, Part part, int x, int y, int w, int size) {
  if (!IsWindow(h)) return;
  SetWindowSubclass(h,draw,part,0);
  position(h,x,y,w,size);
}
bool init(HWND parent, const std::wstring &path) {
  HIGHCONTRAST hc{sizeof(HIGHCONTRAST),0,nullptr};
  if (SystemParametersInfo(SPI_GETHIGHCONTRAST,sizeof(hc),&hc,0) && (hc.dwFlags&HCF_HIGHCONTRASTON))
    return false;
  MONITORINFO monitor{};
  monitor.cbSize=sizeof(monitor);
  if (!GetMonitorInfo(MonitorFromWindow(parent,MONITOR_DEFAULTTONEAREST),&monitor)) return false;
  const RECT work = monitor.rcWork;
  HDC dc = GetDC(parent);
  scale = std::min({GetDeviceCaps(dc,LOGPIXELSX)/96.f,(work.right-work.left-28)/float(width),
                    (work.bottom-work.top-64)/float(height)});
  ReleaseDC(parent,dc);
  if (scale < .85f) return false;
  GdiplusStartupInput in;
  if (GdiplusStartup(&token,&in,nullptr) != Ok) return false;
  banner = Bitmap::FromFile(path.c_str());
  if (!banner || banner->GetLastStatus()!=Ok) {
    delete banner;
    GdiplusShutdown(token);
    return false;
  }
  frame=parent;
  normal=font(16,FW_NORMAL);
  titleFont=font(28,FW_BOLD);
  background=CreateSolidBrush(paperRGB);
  SetWindowSubclass(frame,draw,Parent,DWORD_PTR(titleFont));
  RECT area{0,0,px(width),px(height)};
  const LONG style = GetWindowLong(frame,GWL_STYLE) | WS_CLIPCHILDREN;
  SetWindowLong(frame,GWL_STYLE,style);
  AdjustWindowRectEx(&area,style,FALSE,GetWindowLong(frame,GWL_EXSTYLE));
  const int w = area.right-area.left, size = area.bottom-area.top;
  SetWindowPos(frame,nullptr,(work.left+work.right-w)/2,(work.top+work.bottom-size)/2,
               w,size,SWP_NOZORDER|SWP_NOACTIVATE);
  return true;
}

#ifdef PB_PREVIEW
// Only linked into the no-payload fixture. Render the actual wizard client
// and children to a memory DC so tests can inspect layout without a desktop grab.
void renderClient(HWND h,HDC dc) {
  SendMessage(h,WM_PRINTCLIENT,WPARAM(dc),PRF_CLIENT|PRF_ERASEBKGND);
  for (HWND child=GetWindow(h,GW_CHILD); child; child=GetWindow(child,GW_HWNDNEXT)) {
    if (!(GetWindowLong(child,GWL_STYLE)&WS_VISIBLE)) continue;
    RECT rect{};
    GetClientRect(child,&rect);
    MapWindowPoints(child,h,reinterpret_cast<POINT*>(&rect),2);
    int saved=SaveDC(dc);
    IntersectClipRect(dc,rect.left,rect.top,rect.right,rect.bottom);
    OffsetViewportOrgEx(dc,rect.left,rect.top,nullptr);
    renderClient(child,dc);
    RestoreDC(dc,saved);
  }
}
void CALLBACK snapshot(HWND h, UINT, UINT_PTR timer, DWORD) {
  KillTimer(h,timer);
  RECT r{};
  GetClientRect(h,&r);
  Bitmap image(r.right,r.bottom,PixelFormat32bppRGB);
  {
    Graphics graphics(&image);
    HDC dc=graphics.GetHDC();
    // WM_PRINT includes the OS caption offset, but our bitmap is client-sized.
    renderClient(h,dc);
    graphics.ReleaseHDC(dc);
  }
  CLSID png = {0x557cf406,0x1a04,0x11d3,{0x9a,0x73,0,0,0xf8,0x1e,0xf3,0x2e}};
  const wchar_t *names[]={L"welcome.png",L"scope.png",L"copy.png",L"finish.png"};
  image.Save(names[stage],&png);
  if (stage!=Copy) PostMessage(h,WM_COMMAND,IDOK,LPARAM(GetDlgItem(h,IDOK)));
}
#endif

void style(HWND parent, Stage current, HWND inner, HWND a, HWND b, const std::wstring &path) {
  if (!IsWindow(inner) || (!frame && !init(parent,path))) return;
  stage=current;
  panel=inner;
  for (HWND h=GetWindow(frame,GW_CHILD); h; h=GetWindow(h,GW_HWNDNEXT)) {
    wchar_t cls[32]{};
    GetClassName(h,cls,32);
    if (!lstrcmpi(cls,L"Static")) ShowWindow(h,SW_HIDE);
  }
  SetWindowLong(inner,GWL_STYLE,GetWindowLong(inner,GWL_STYLE) | WS_CLIPCHILDREN);
  SetWindowSubclass(inner,draw,Page,0);
  SetWindowPos(inner,HWND_TOP,0,0,px(width),px(footer),SWP_NOACTIVATE);
  control(GetDlgItem(frame,IDCANCEL),Cancel,24,451,92,46);
  control(GetDlgItem(frame,3),Back,472,451,106,46);
  control(GetDlgItem(frame,IDOK),Next,586,451,154,46);
  if (stage!=Copy) {
    for (HWND h=GetWindow(inner,GW_CHILD); h; h=GetWindow(h,GW_HWNDNEXT))
      if (h!=a && h!=b) ShowWindow(h,SW_HIDE);
  }
  switch (stage) {
  case Welcome:
    streamingOffered = a != nullptr;
    if (a) {
#ifdef PB_PREVIEW
      if (GetEnvironmentVariableW(L"PB_TEST_DECLINE_STREAMING",nullptr,0)) SendMessage(a,BM_CLICK,0,0);
#endif
      label(L"Welcome to PlayBound",L"Bring your games, friends and parties together on this PC.");
      control(a,Streaming,40,288,700,100);
    } else label(L"Welcome to PlayBound",L"Install the launcher now. When it opens, you can choose two optional extras.");
    break;
  case Scope:
    label(L"Who will use PlayBound?",L"Choose which Windows accounts can open the launcher.");
    control(a,Current,40,274,700,66);
    control(b,Everyone,40,348,700,66);
    break;
  case Copy: {
    label(L"Installing PlayBound",L"");
    HWND status = GetDlgItem(inner,1006);
    SendMessage(status,WM_SETFONT,WPARAM(normal),FALSE);
    position(status,42,245,696,27);
    HWND progress = GetDlgItem(inner,1004);
    if (progress) {
      copyStarted = GetTickCount();
      SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&animateCopy,0);
      control(progress,Progress,42,281,696,25);
      SetTimer(progress,activityTimer,animateCopy ? 50 : 1000,nullptr);
    }
    control(GetDlgItem(inner,1027),Details,40,324,161,42);
    position(GetDlgItem(inner,1016),42,316,696,102);
    break;
  }
  case Finish:
    if (b) {
      label(L"Restart to finish setup",L"Save your work before restarting Windows.");
      position(a,42,293,696,42);
      position(b,42,350,696,42);
    } else {
      label(L"PlayBound is ready",streamNote.empty() ? L"Open your library to find installed games or start a party with friends." : streamNote.c_str());
      control(a,Launch,40,299,700,60);
    }
    break;
  }
  RedrawWindow(frame,nullptr,nullptr,RDW_INVALIDATE|RDW_ALLCHILDREN);
#ifdef PB_PREVIEW
  SetTimer(frame,54213,stage==Copy ? 450 : 200,snapshot);
#endif
}

// Unicode NSIS plug-in stack. Keep the DLL loaded while the native controls
// use its drawing callbacks. No installs, files or window handles leave NSIS.
struct Entry { Entry *next; wchar_t value[1]; };
std::wstring pop(Entry **stack) {
  Entry *item=*stack;
  if (!item) return {};
  *stack=item->next;
  std::wstring value(item->value);
  GlobalFree(item);
  return value;
}
}

extern "C" __declspec(dllexport) void __cdecl Skin(HWND parent, int, wchar_t*, Entry **stack, void*) {
  const Stage current = Stage(_wtoi(pop(stack).c_str()));
  HWND inner = HWND(wcstoul(pop(stack).c_str(),nullptr,0));
  HWND a = HWND(wcstoul(pop(stack).c_str(),nullptr,0));
  HWND b = HWND(wcstoul(pop(stack).c_str(),nullptr,0));
  version=pop(stack);
  const auto path = pop(stack);
  streamNote=pop(stack);
  style(parent,current,inner,a,b,path);
}
