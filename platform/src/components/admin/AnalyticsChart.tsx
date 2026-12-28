"use client";

import { useEffect, useRef } from "react";
import { init, use as registerCharts, graphic } from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { formatValue, type Metric, type Point } from "@/lib/admin/analyticsReport";

registerCharts([LineChart, GridComponent, TooltipComponent, SVGRenderer]);

export default function AnalyticsChart({ metric, dates, compare }: {
  metric: Metric; dates: string[]; compare: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = host.current!;
    const chart = init(node, undefined, { renderer: "svg" });
    const css = getComputedStyle(node);
    const token = (name: string) => css.getPropertyValue("--" + name).trim();
    const primary = token("primary"), muted = token("muted-foreground");
    const n = dates.length / 2;
    const line = (previous: boolean) => ({
      type: "line" as const,
      name: previous ? "Previous period" : "Selected period",
      data: previous ? metric.daily.slice(0, n) : metric.daily.slice(n),
      symbol: "circle", showSymbol: n === 7, symbolSize: 6,
      itemStyle: { color: previous ? muted : primary },
      lineStyle: { width: previous ? 1.6 : 2.8, type: previous ? "dashed" as const : "solid" as const },
      areaStyle: previous ? undefined : {
        opacity: 0.24,
        color: new graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: primary }, { offset: 1, color: token("card") }]),
      },
    });
    function draw() {
      const ticks = Math.min(n, 10, Math.max(2, Math.floor((node.clientWidth - 64) / 76) + 1));
      const visible = new Set(Array.from({ length: ticks }, (_, i) => Math.round(i * (n - 1) / (ticks - 1))));
      chart.resize();
      chart.setOption({
        animation: false,
        textStyle: { color: muted, fontFamily: css.fontFamily },
        grid: { left: 4, right: 24, bottom: 6, top: 12, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
        xAxis: {
          type: "category", data: dates.slice(n), boundaryGap: false,
          axisLabel: { interval: (i: number) => visible.has(i), fontSize: 11, color: muted, margin: 12 },
          axisLine: { show: false }, axisTick: { show: false },
        },
        yAxis: {
          type: "value", min: (extent: { min: number }) => Math.min(0, extent.min), minInterval: metric.rate || metric.unit ? undefined : 1, splitNumber: 4,
          axisLabel: { color: muted, fontSize: 11, formatter: (v: number) => metric.rate ? v + "%" : (metric.unit === "usd" ? "$" : "") + v.toLocaleString("en-US", { notation: "compact" }) + (metric.unit === "minutes" ? "m" : metric.unit === "hours" ? "h" : "") },
          splitLine: { lineStyle: { color: token("border") } },
        },
        tooltip: {
          trigger: "axis", confine: true, transitionDuration: 0,
          backgroundColor: token("popover"), borderColor: token("border"),
          textStyle: { color: token("foreground"), fontSize: 12 },
          formatter: (items: { dataIndex: number }[]) => {
            const i = items[0].dataIndex;
            const row = (j: number) => {
              const value: Point = metric.daily[j];
              const formatted = formatValue(value, metric);
              return dates[j] + " &nbsp; <b>" + formatted + "</b>";
            };
            return row(i + n) + (compare ? "<br>" + row(i) : "");
          },
        },
        series: compare ? [line(false), line(true)] : [line(false)],
      }, true);
    }
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [metric, dates, compare]);
  return <div ref={host} role="img" aria-label={metric.label + " by day. Exact values in Daily data."} className="h-56 w-full min-w-0 sm:h-64" />;
}
