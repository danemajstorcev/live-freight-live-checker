$(function () {
  const API_ENDPOINT = "rates.json";
  const LOAD_DELAY = 1400;
  const DAYS_LABEL = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Today"];

  let allData = null;
  let currentRoute = null;
  let searchHistory = [];

  const $form = $("#search-form");
  const $btnSearch = $("#btn-search");
  const $btnText = $btnSearch.find(".btn-text");
  const $btnSpinner = $btnSearch.find(".btn-spinner");
  const $skeleton = $("#skeleton-panel");
  const $results = $("#results-panel");
  const $placeholder = $("#results-placeholder");
  const $chips = $("#recent-chips");

  $.ajax({
    url: API_ENDPOINT,
    method: "GET",
    dataType: "json",
    success: function (data) {
      allData = data;
      populateSelects(data);
    },
    error: function (xhr, status, err) {
      console.warn("Could not load rates.json. Using embedded fallback.", err);
      allData = getEmbeddedFallback();
      populateSelects(allData);
    },
  });

  function populateSelects(data) {
    const $origin = $("#origin");
    const $dest = $("#destination");

    $origin.find("option:not(:first)").remove();
    $dest.find("option:not(:first)").remove();

    $.each(data.major_markets, function (i, m) {
      const opt = `<option value="${m.code}">${m.city}, ${m.state}</option>`;
      $origin.append(opt);
      $dest.append(opt);
    });
  }

  $form.on("submit", function (e) {
    e.preventDefault();
    runSearch();
  });

  function runSearch() {
    const origin = $("#origin").val();
    const dest = $("#destination").val();
    const equipment = $("#equipment").val();
    const weight = $("#weight").val();

    if (!origin || !dest) {
      shakeField(!origin ? "#origin" : "#destination");
      return;
    }
    if (origin === dest) {
      shakeField("#destination");
      showFieldError("#destination", "Origin and destination must differ");
      return;
    }

    clearFieldErrors();
    setLoading(true);

    const originLabel = $("#origin option:selected").text();
    const destLabel = $("#destination option:selected").text();
    addToHistory(originLabel, destLabel, origin, dest);

    simulateAjaxRequest(origin, dest, equipment, weight);
  }

  function simulateAjaxRequest(origin, dest, equipment, weight) {
    setTimeout(function () {
      const result = findRoute(origin, dest, allData);

      if (result) {
        currentRoute = applyEquipmentFilter(result, equipment);
        renderResults(currentRoute);
      } else {
        renderNoResults(origin, dest);
      }

      setLoading(false);
    }, LOAD_DELAY);
  }

  function findRoute(origin, dest, data) {
    let route = $.grep(data.routes, function (r) {
      return r.id === `${origin}-${dest}` || r.id === `${dest}-${origin}`;
    })[0];

    if (!route) {
      route = generateSyntheticRoute(origin, dest, data);
    }
    return route;
  }

  function applyEquipmentFilter(route, equipment) {
    if (!equipment) return route;
    const filtered = $.extend(true, {}, route);
    filtered.loads = $.grep(filtered.loads, function (l) {
      return !equipment || l.equipment === equipment || equipment === "";
    });
    const multipliers = {
      Reefer: 1.18,
      Flatbed: 1.08,
      "Step Deck": 1.12,
      Tanker: 1.22,
      "Dry Van": 1.0,
    };
    const mult = multipliers[equipment] || 1.0;
    if (mult !== 1.0) {
      filtered.market_rate = Math.round(filtered.market_rate * mult);
      filtered.week_low = Math.round(filtered.week_low * mult);
      filtered.week_high = Math.round(filtered.week_high * mult);
      filtered.rate_per_mile = +(filtered.rate_per_mile * mult).toFixed(2);
      filtered.trend_data = $.map(filtered.trend_data, function (v) {
        return Math.round(v * mult);
      });
      filtered.selected_equipment = equipment;
    }
    return filtered;
  }

  function generateSyntheticRoute(origin, dest, data) {
    const oMarket = $.grep(data.major_markets, function (m) {
      return m.code === origin;
    })[0];
    const dMarket = $.grep(data.major_markets, function (m) {
      return m.code === dest;
    })[0];
    if (!oMarket || !dMarket) return null;

    const baseMile = 1400 + Math.floor(Math.random() * 800);
    const ratePerMile = 1.45 + Math.random() * 0.6;
    const baseRate = Math.round(baseMile * ratePerMile);
    const trendDir = ["up", "flat", "down"][Math.floor(Math.random() * 3)];
    const trendPct =
      parseFloat((Math.random() * 7).toFixed(1)) *
      (trendDir === "down" ? -1 : 1);

    const trendData = [];
    let val = baseRate * 0.88;
    for (let i = 0; i < 7; i++) {
      val += (Math.random() - 0.42) * 120;
      trendData.push(Math.round(val));
    }
    trendData[6] = baseRate;

    const brokers = [
      "CH Robinson",
      "Echo Global",
      "Coyote Logistics",
      "XPO Logistics",
      "Total Quality",
    ];
    const equipment = ["Dry Van", "Dry Van", "Dry Van", "Flatbed", "Reefer"];
    const loads = brokers.map(function (b, i) {
      const offset = Math.round((Math.random() - 0.5) * 300);
      return {
        broker: b,
        rate: baseRate + offset,
        pickup: "2025-01-14",
        delivery: `2025-01-${16 + Math.floor(Math.random() * 2)}`,
        equipment: equipment[i],
        availability: Math.round(40 + Math.random() * 60),
        ref:
          b.substring(0, 3).toUpperCase().replace(/\s/g, "") +
          "-" +
          Math.floor(10000 + Math.random() * 90000),
      };
    });

    return {
      id: `${origin}-${dest}`,
      origin: `${oMarket.city}, ${oMarket.state}`,
      destination: `${dMarket.city}, ${dMarket.state}`,
      distance_miles: baseMile,
      transit_days: baseMile > 1500 ? 3 : 2,
      market_rate: baseRate,
      rate_per_mile: +ratePerMile.toFixed(2),
      week_low: Math.round(baseRate * 0.91),
      week_high: Math.round(baseRate * 1.09),
      trend: trendDir,
      trend_pct: Math.abs(trendPct),
      fuel_surcharge: 0.29 + parseFloat((Math.random() * 0.06).toFixed(2)),
      load_availability: Math.round(40 + Math.random() * 55),
      market_condition: ["tight", "balanced", "soft"][
        Math.floor(Math.random() * 3)
      ],
      trend_data: trendData,
      loads: loads,
    };
  }

  function renderResults(route) {
    $placeholder.hide();
    $results.hide();

    buildRouteHeader(route);
    buildStatGrid(route);
    buildChart(route.trend_data);
    buildLoadsTable(route.loads, route);

    $results.addClass("visible").hide().fadeIn(300);
  }

  function renderNoResults(origin, dest) {
    $placeholder.show();
    $placeholder
      .find(".placeholder-title")
      .text(`No routes found for ${origin} → ${dest}`);
    $results.removeClass("visible").hide();
  }

  function buildRouteHeader(route) {
    const conditionBadge =
      {
        tight: "badge--amber",
        balanced: "badge--dim",
        soft: "badge--blue",
      }[route.market_condition] || "badge--dim";

    const conditionLabel = {
      tight: "⬆ Tight Market",
      balanced: "— Balanced",
      soft: "⬇ Soft Market",
    }[route.market_condition];

    $("#route-origin").text(route.origin);
    $("#route-dest").text(route.destination);
    $("#route-meta").text(
      `${route.distance_miles.toLocaleString()} mi · ${route.transit_days}-day transit`,
    );
    $("#route-equip-badge").text(route.selected_equipment || "Dry Van");
    $("#route-market-badge")
      .text(conditionLabel)
      .removeClass(
        "badge--green badge--amber badge--red badge--dim badge--blue",
      )
      .addClass(conditionBadge);
  }

  function buildStatGrid(route) {
    const trendIcon = { up: "▲", down: "▼", flat: "—" }[route.trend];
    const trendClass = { up: "up", down: "down", flat: "flat" }[route.trend];

    animateCount("#stat-rate", 0, route.market_rate, "$", "");
    $("#stat-rate-delta")
      .text(`${trendIcon} ${Math.abs(route.trend_pct)}% this week`)
      .removeClass("up down flat")
      .addClass(trendClass);

    $("#stat-rpm").text(`$${route.rate_per_mile.toFixed(2)}`);

    $("#stat-range").text(
      `$${route.week_low.toLocaleString()} – $${route.week_high.toLocaleString()}`,
    );

    const avail = route.load_availability;
    const availClass = avail >= 70 ? "up" : avail >= 45 ? "flat" : "down";
    $("#stat-avail").text(`${avail}%`);
    $("#stat-avail-delta")
      .text(
        avail >= 70
          ? "▲ Good availability"
          : avail >= 45
            ? "— Moderate"
            : "▼ Limited capacity",
      )
      .removeClass("up down flat")
      .addClass(availClass);
  }

  function animateCount($el, from, to, prefix, suffix) {
    $({ val: from }).animate(
      { val: to },
      {
        duration: 900,
        easing: "swing",
        step: function () {
          $($el).text(prefix + Math.round(this.val).toLocaleString() + suffix);
        },
        complete: function () {
          $($el).text(prefix + to.toLocaleString() + suffix);
        },
      },
    );
  }

  function buildChart(data) {
    const svg = document.getElementById("rate-chart");
    const W = svg.clientWidth || 580;
    const H = svg.clientHeight || 140;
    const padL = 10;
    const padR = 10;
    const padT = 16;
    const padB = 24;

    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    const minVal = Math.min.apply(null, data) * 0.97;
    const maxVal = Math.max.apply(null, data) * 1.02;

    function xPos(i) {
      return padL + (i / (data.length - 1)) * chartW;
    }
    function yPos(val) {
      return padT + chartH - ((val - minVal) / (maxVal - minVal)) * chartH;
    }

    const points = data
      .map(function (v, i) {
        return `${xPos(i)},${yPos(v)}`;
      })
      .join(" ");

    const areaPoints = [
      `${xPos(0)},${padT + chartH}`,
      ...data.map(function (v, i) {
        return `${xPos(i)},${yPos(v)}`;
      }),
      `${xPos(data.length - 1)},${padT + chartH}`,
    ].join(" ");

    let gridHTML = "";
    [0.25, 0.5, 0.75].forEach(function (p) {
      const y = padT + chartH * (1 - p);
      const val = Math.round(minVal + (maxVal - minVal) * p);
      gridHTML += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}"
                    stroke="#1e2d38" stroke-width="1" stroke-dasharray="3,4"/>`;
      gridHTML += `<text x="${padL}" y="${y - 4}"
                    font-family="IBM Plex Mono,monospace" font-size="9"
                    fill="#3d5565">$${val.toLocaleString()}</text>`;
    });

    let labelsHTML = "";
    DAYS_LABEL.forEach(function (label, i) {
      const x = xPos(i);
      labelsHTML += `<text x="${x}" y="${H - 4}" text-anchor="middle"
                      font-family="IBM Plex Mono,monospace" font-size="9"
                      fill="${i === DAYS_LABEL.length - 1 ? "#1ddb8b" : "#3d5565"}">${label}</text>`;
    });

    const todayX = xPos(data.length - 1);
    const todayY = yPos(data[data.length - 1]);

    const svgContent = `
      <defs>
        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%"   stop-color="#1ddb8b" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#1ddb8b" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${gridHTML}
      ${labelsHTML}
      <polygon points="${areaPoints}" fill="url(#areaGrad)" class="chart-area"/>
      <polyline points="${points}"
        fill="none"
        stroke="#1ddb8b"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="chart-line"/>
      <circle cx="${todayX}" cy="${todayY}" r="4"
        fill="#080c0e" stroke="#1ddb8b" stroke-width="2"/>
      <circle cx="${todayX}" cy="${todayY}" r="2"
        fill="#1ddb8b"/>
    `;

    svg.innerHTML = svgContent;

    const $tooltip = $("#chart-tooltip");
    $(svg)
      .off("mousemove")
      .on("mousemove", function (e) {
        const rect = svg.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const idx = Math.round(((mouseX - padL) / chartW) * (data.length - 1));
        const clamped = Math.max(0, Math.min(data.length - 1, idx));

        const tx = xPos(clamped);
        const ty = yPos(data[clamped]);

        $tooltip
          .css({
            left: tx + "px",
            top: ty - 36 + "px",
            opacity: 1,
          })
          .html(
            `<strong>$${data[clamped].toLocaleString()}</strong> · ${DAYS_LABEL[clamped]}`,
          );
      })
      .on("mouseleave", function () {
        $tooltip.css("opacity", 0);
      });
  }

  function buildLoadsTable(loads, route) {
    const $tbody = $("#loads-tbody");
    const $count = $("#loads-count");
    $tbody.empty();

    if (!loads || loads.length === 0) {
      $tbody.append(
        `<tr><td colspan="6" style="text-align:center;color:#3d5565;padding:1.5rem;font-family:monospace;font-size:0.72rem;">No loads found for this equipment type</td></tr>`,
      );
      $count.text("0 loads");
      return;
    }

    $count.text(`${loads.length} load${loads.length !== 1 ? "s" : ""} found`);

    $.each(loads, function (i, load) {
      const availColor =
        load.availability >= 70
          ? "#1ddb8b"
          : load.availability >= 40
            ? "#f5a623"
            : "#e05252";
      const row = `
        <tr title="Click to copy ref: ${load.ref}">
          <td class="col-broker">${load.broker}</td>
          <td class="col-rate">$${load.rate.toLocaleString()}</td>
          <td>${load.equipment}</td>
          <td>${formatDate(load.pickup)}</td>
          <td>
            <div class="availability-bar">
              <div class="availability-fill" style="width:0%;background:${availColor}" data-width="${load.availability}%"></div>
            </div>
          </td>
          <td style="color:#3d5565">${load.ref}</td>
        </tr>`;
      $tbody.append(row);
    });

    setTimeout(function () {
      $(".availability-fill").each(function () {
        const w = $(this).data("width");
        $(this).animate({ width: w }, 600);
      });
    }, 350);

    $("#loads-tbody tr").on("click", function () {
      const ref = $(this).attr("title").replace("Click to copy ref: ", "");
      copyToClipboard(ref);
      flashRow($(this));
    });
  }

  function setLoading(isLoading) {
    if (isLoading) {
      $btnSearch.addClass("loading");
      $btnSpinner.show();
      $btnText.text("Fetching rates...");
      $placeholder.hide();
      $results.hide().removeClass("visible");
      $skeleton.addClass("visible").hide().fadeIn(200);
    } else {
      $btnSearch.removeClass("loading");
      $btnSpinner.hide();
      $btnText.text("Check Rates");
      $skeleton.fadeOut(150, function () {
        $(this).removeClass("visible");
      });
    }
  }

  function addToHistory(originLabel, destLabel, originCode, destCode) {
    const entry = {
      label: `${originLabel.split(",")[0]} → ${destLabel.split(",")[0]}`,
      origin: originCode,
      dest: destCode,
    };
    searchHistory = $.grep(searchHistory, function (h) {
      return h.label !== entry.label;
    });
    searchHistory.unshift(entry);
    if (searchHistory.length > 4) searchHistory.pop();
    renderChips();
  }

  function renderChips() {
    $chips.empty();
    $.each(searchHistory, function (i, h) {
      const chip = $(`<span class="chip">${h.label}</span>`);
      chip.on("click", function () {
        $("#origin").val(h.origin);
        $("#destination").val(h.dest);
        runSearch();
      });
      $chips.append(chip);
    });
  }

  function formatDate(str) {
    const d = new Date(str);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function shakeField(selector) {
    const $el = $(selector).closest(".field");
    $el.css("animation", "none");
    setTimeout(function () {
      $el.css("animation", "shake 0.35s ease");
    }, 10);
    setTimeout(function () {
      $el.css("animation", "");
    }, 400);
  }

  function showFieldError(selector, msg) {
    $(selector).closest(".field").find(".field__error").text(msg).fadeIn(150);
  }

  function clearFieldErrors() {
    $(".field__error").fadeOut(100);
  }

  function flashRow($row) {
    $row.css("background", "rgba(29,219,139,0.07)");
    setTimeout(function () {
      $row.css("background", "");
    }, 600);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(function () {});
    }
  }

  $("head").append(`
    <style>
      @keyframes shake {
        0%,100%{ transform: translateX(0); }
        20%    { transform: translateX(-5px); }
        40%    { transform: translateX(5px); }
        60%    { transform: translateX(-3px); }
        80%    { transform: translateX(3px); }
      }
    </style>
  `);

  function getEmbeddedFallback() {
    return {
      routes: [
        {
          id: "CHI-LAX",
          origin: "Chicago, IL",
          destination: "Los Angeles, CA",
          distance_miles: 2018,
          transit_days: 3,
          market_rate: 3240,
          rate_per_mile: 1.61,
          week_low: 2950,
          week_high: 3540,
          trend: "up",
          trend_pct: 4.2,
          fuel_surcharge: 0.32,
          load_availability: 82,
          market_condition: "tight",
          trend_data: [2780, 2890, 2950, 3040, 3180, 3100, 3240],
          loads: [
            {
              broker: "Echo Global",
              rate: 3200,
              pickup: "2025-01-14",
              delivery: "2025-01-17",
              equipment: "Dry Van",
              availability: 90,
              ref: "EGL-44821",
            },
            {
              broker: "Coyote Logistics",
              rate: 3350,
              pickup: "2025-01-14",
              delivery: "2025-01-17",
              equipment: "Dry Van",
              availability: 70,
              ref: "COY-19034",
            },
            {
              broker: "CH Robinson",
              rate: 3180,
              pickup: "2025-01-15",
              delivery: "2025-01-18",
              equipment: "Dry Van",
              availability: 95,
              ref: "CHR-87223",
            },
          ],
        },
      ],
      major_markets: [
        { city: "Chicago", state: "IL", code: "CHI" },
        { city: "Los Angeles", state: "CA", code: "LAX" },
        { city: "Atlanta", state: "GA", code: "ATL" },
        { city: "Dallas", state: "TX", code: "DAL" },
        { city: "New York", state: "NY", code: "NYC" },
        { city: "Miami", state: "FL", code: "MIA" },
        { city: "Seattle", state: "WA", code: "SEA" },
        { city: "Denver", state: "CO", code: "DEN" },
        { city: "Houston", state: "TX", code: "HOU" },
      ],
    };
  }
});
