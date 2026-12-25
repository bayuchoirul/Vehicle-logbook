/**
 * @typedef {Object} Vehicle
 * @property {string} id
 * @property {string} [user_id]
 * @property {string} name
 * @property {"matic" | "bebek" | string} [vehicle_type]
 * @property {string | null} [plate_number]
 * @property {string | null} [brand_model]
 * @property {string | null} [fuel_type]
 * @property {number | null} [tank_capacity_liters]
 * @property {number | null} [initial_odometer_km]
 * @property {string | null} [tax_due_date]
 * @property {string | null} [plate_due_date]
 * @property {string | null} [whatsapp_number]
 * @property {number | null} [oil_change_interval_months]
 * @property {string} [created_at]
 */

/**
 * @typedef {Object} FuelLog
 * @property {string} id
 * @property {string} vehicle_id
 * @property {string} logged_at
 * @property {number} odometer_km
 * @property {number} liters
 * @property {number} total_cost
 * @property {number | null} [price_per_liter]
 * @property {string | null} [fuel_brand]
 * @property {string | null} [station_name]
 * @property {boolean} [is_full_tank]
 * @property {string | null} [notes]
 */

/**
 * @typedef {Object} MaintenanceLog
 * @property {string} id
 * @property {string} vehicle_id
 * @property {string} logged_at
 * @property {number} odometer_km
 * @property {string} category
 * @property {string} title
 * @property {string | null} [workshop_name]
 * @property {number} total_cost
 * @property {number | null} [next_due_km]
 * @property {string | null} [notes]
 */

/**
 * @typedef {Object} Trip
 * @property {string} id
 * @property {string} vehicle_id
 * @property {string} started_at
 * @property {string} origin
 * @property {string} destination
 * @property {number} distance_km
 * @property {number | null} [odometer_start]
 * @property {number | null} [odometer_end]
 * @property {string | null} [notes]
 * @property {string} [created_at]
 */

/**
 * @typedef {Object} FuelPriceOption
 * @property {string} [id]
 * @property {string} brand
 * @property {string} product_name
 * @property {string | null} [spec_label]
 * @property {number} price_per_liter
 */

/**
 * @typedef {Object} VehicleComponentRule
 * @property {string} id
 * @property {string} vehicle_type
 * @property {string} badge_label
 * @property {string} category_name
 * @property {string | null} [description]
 * @property {number | null} [interval_km]
 * @property {number | null} [default_max_km]
 * @property {number | null} [interval_months]
 * @property {number | null} [default_max_months]
 * @property {number | null} [warn_threshold_pct]
 * @property {number | null} [crit_threshold_pct]
 */

/**
 * @typedef {Object} EfficiencyPoint
 * @property {string} logged_at
 * @property {number} odometer_km
 * @property {number} distance_km
 * @property {number} liters_used
 * @property {number} km_per_liter
 */

/**
 * @typedef {Object} VehicleTelemetrySummary
 * @property {number} currentOdometer
 * @property {number} trackedDistance
 * @property {number} totalFuelCost
 * @property {number} totalFuelLiters
 * @property {number} totalMaintenanceCost
 * @property {number} totalSpend
 * @property {number | null} fuelCostPerKm
 * @property {number | null} maintCostPerKm
 * @property {number | null} totalCostPerKm
 * @property {number} fuelSharePct
 * @property {number} maintSharePct
 * @property {number | null} avgKmPerFill
 * @property {number | null} avgKmPerMonth
 * @property {number | null} daysSinceLastLog
 * @property {number | null} avgKmPerLiter
 * @property {number | null} lastKmPerLiter
 * @property {EfficiencyPoint[]} efficiencySeries
 */

/**
 * @typedef {Object} MonthlyReportSummary
 * @property {string} monthKey
 * @property {string} monthLabel
 * @property {number | null} startOdometer
 * @property {number | null} endOdometer
 * @property {number} distanceKm
 * @property {{
 *   fillCount: number,
 *   totalLiters: number,
 *   totalCost: number,
 *   avgPricePerLiter: number | null,
 *   avgKmPerLiter: number | null,
 *   costPerKm: number | null,
 *   logs: FuelLog[]
 * }} fuel
 * @property {{
 *   serviceCount: number,
 *   totalCost: number,
 *   costPerKm: number | null,
 *   logs: MaintenanceLog[]
 * }} maintenance
 * @property {number} totalCost
 * @property {number | null} totalCostPerKm
 */

/**
 * @typedef {Object} TaxReminderItem
 * @property {"tax" | "plate"} kind
 * @property {string} label
 * @property {string} dueDate
 * @property {number} daysRemaining
 * @property {boolean} overdue
 * @property {boolean} urgent
 * @property {boolean} paid
 * @property {boolean} canPay
 * @property {boolean} needsProfileSync
 */

/**
 * @typedef {Object} ServiceReminderItem
 * @property {string} title
 * @property {string} category
 * @property {number} nextDueKm
 * @property {number} remainingKm
 * @property {boolean} overdue
 */

/**
 * @typedef {Object} MonthlySpendBucket
 * @property {string} key
 * @property {string} label
 * @property {number} fuel
 * @property {number} maintenance
 * @property {number} total
 */

/**
 * @typedef {Object} FuelBrandSummary
 * @property {string} brand
 * @property {number} fillCount
 * @property {number} totalLiters
 * @property {number} totalCost
 * @property {number} avgPricePerLiter
 */

/**
 * @typedef {Object} ComponentRuleEvaluation
 * @property {VehicleComponentRule} rule
 * @property {MaintenanceLog | undefined} matchedLog
 * @property {boolean} hasServiceHistory
 * @property {number} maxKm
 * @property {number} maxMonths
 * @property {number} warnPct
 * @property {number} critPct
 * @property {number} baseOdo
 * @property {string} baseDate
 * @property {number} usedKm
 * @property {number | null} targetOdo
 * @property {boolean} hasKmIndicator
 * @property {number} kmWearPct
 * @property {number} remainingKm
 * @property {number} spanKm
 * @property {boolean} hasTimeIndicator
 * @property {number} timeWearPct
 * @property {string} targetDate
 * @property {number} elapsedDays
 * @property {number} remainingDays
 * @property {number} peakWearPct
 * @property {number} secondaryWearPct
 */

/**
 * @typedef {"no-history" | "scheduled" | "due-soon" | "due-today" | "overdue"} OilChangeReminderStatus
 */

/**
 * @typedef {Object} OilChangeReminder
 * @property {boolean} hasHistory
 * @property {string} lastChangeDate
 * @property {number} lastChangeOdometer
 * @property {number} intervalMonths
 * @property {number} leadDays
 * @property {string} dueDate
 * @property {string} reminderDate
 * @property {number} daysUntilDue
 * @property {number} daysUntilReminder
 * @property {number} intervalDays
 * @property {number} elapsedDays
 * @property {number} progressPct
 * @property {"h3" | "h1" | "due" | "overdue" | null} stage
 * @property {OilChangeReminderStatus} status
 * @property {boolean} shouldNotify
 */

/**
 * @typedef {"overdue" | "due-soon" | "scheduled" | "no-history"} ServiceReminderStatus
 */

/**
 * @typedef {Object} RuleServiceReminder
 * @property {string} ruleId
 * @property {string} categoryName
 * @property {string} badgeLabel
 * @property {string} vehicleType
 * @property {string} description
 * @property {number} maxKm
 * @property {number} maxMonths
 * @property {boolean} hasServiceHistory
 * @property {string} lastServiceDate
 * @property {number} lastServiceOdo
 * @property {number | null} nextDueKm
 * @property {number | null} remainingKm
 * @property {string} nextDueDate
 * @property {number | null} remainingDays
 * @property {number} peakWearPct
 * @property {ServiceReminderStatus} status
 * @property {number} severityRank
 */

/**
 * @typedef {Object} GeoCoords
 * @property {number} lat
 * @property {number} lon
 */

/**
 * @typedef {Object} NearbyStation
 * @property {string} id
 * @property {string} name
 * @property {string} brand
 * @property {number | null} lat
 * @property {number | null} lon
 * @property {number | null} distanceMeters
 * @property {string} distanceLabel
 * @property {string} mapsUrl
 * @property {"live" | "fallback"} source
 * @property {number} [visitCount]
 * @property {string | null} [lastFuelProduct]
 */

/**
 * @typedef {Object} NearbyStationsState
 * @property {boolean} loading
 * @property {"idle" | "live" | "cached" | "fallback"} mode
 * @property {string} warningMessage
 * @property {NearbyStation[]} items
 * @property {boolean} canRetry
 */

/**
 * @typedef {Object} DashboardModalState
 * @property {boolean} isAdmin
 * @property {Vehicle[]} vehicles
 * @property {string} activeVehicleId
 * @property {FuelPriceOption[]} fuelPrices
 * @property {VehicleComponentRule[]} componentRules
 * @property {FuelLog[]} fuelLogs
 * @property {MaintenanceLog[]} maintenanceLogs
 */

export {};