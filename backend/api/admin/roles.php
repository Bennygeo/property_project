<?php
/**
 * /api/admin/roles.php
 * Administrative Role & Access Governance API for Super Admin.
 * Strictly maintains ONLY the authorized platform roles:
 * 1. Super admin - Full platform access
 * 2. Developer - Access only their authorised company and projects
 * 3. Sales executive - Manage assigned leads and customer follow-ups
 * 4. Property advisor - Manage advisory sessions and recommendations
 * 5. Operations executive - Manage site visits and coordination
 * 6. Finance admin - Payments, subscriptions and commissions
 * 7. Content / GIS admin - Localities, maps, media and project information
 * 8. Public visitor - Browse permitted public project information
 */

declare(strict_types=1);

require_once __DIR__ . '/../../config/database.php';
require_once __DIR__ . '/../../helpers/response.php';
require_once __DIR__ . '/../../helpers/auth_token.php';

use Mannidam\Config\Database;
use Mannidam\Helpers\Response;
use Mannidam\Helpers\AuthToken;

Response::initCors();

$method = $_SERVER['REQUEST_METHOD'];
$db = (new Database())->getConnection();
AuthToken::ensureUsersAuthColumns($db);

// Explicit Platform Roles Catalog
$ROLES_CATALOG = [
    'super_admin' => [
        'id'          => 'super_admin',
        'name'        => 'Super admin',
        'badgeColor'  => 'purple',
        'description' => 'Full platform access: Total governance, user provisioning, database, projects, financials & settings.',
        'level'       => 1,
        'dashboardRoute' => '/admin',
        'defaultPermissions' => [
            'all_access', 'role_governance', 'developer_access', 'sales_leads',
            'advisory_sessions', 'site_visits', 'finance_payments', 'gis_content'
        ]
    ],
    'developer' => [
        'id'          => 'developer',
        'name'        => 'Developer',
        'badgeColor'  => 'indigo',
        'description' => 'Access only their authorised company and projects.',
        'level'       => 2,
        'dashboardRoute' => '/developer',
        'defaultPermissions' => [
            'developer_access', 'company_projects', 'developer_inventory'
        ]
    ],
    'sales_executive' => [
        'id'          => 'sales_executive',
        'name'        => 'Sales executive',
        'badgeColor'  => 'blue',
        'description' => 'Manage assigned leads and customer follow-ups.',
        'level'       => 3,
        'dashboardRoute' => '/portal/sales',
        'defaultPermissions' => [
            'sales_leads', 'lead_followups', 'customer_communication'
        ]
    ],
    'property_advisor' => [
        'id'          => 'property_advisor',
        'name'        => 'Property advisor',
        'badgeColor'  => 'emerald',
        'description' => 'Manage advisory sessions and recommendations.',
        'level'       => 3,
        'dashboardRoute' => '/portal/advisor',
        'defaultPermissions' => [
            'advisory_sessions', 'property_recommendations', 'buyer_consultation'
        ]
    ],
    'operations_executive' => [
        'id'          => 'operations_executive',
        'name'        => 'Operations executive',
        'badgeColor'  => 'amber',
        'description' => 'Manage site visits and coordination.',
        'level'       => 3,
        'dashboardRoute' => '/portal/operations',
        'defaultPermissions' => [
            'site_visits', 'field_coordination', 'visit_verification'
        ]
    ],
    'finance_admin' => [
        'id'          => 'finance_admin',
        'name'        => 'Finance admin',
        'badgeColor'  => 'teal',
        'description' => 'Payments, subscriptions and commissions.',
        'level'       => 2,
        'dashboardRoute' => '/portal/finance',
        'defaultPermissions' => [
            'finance_payments', 'subscription_ledger', 'commission_payouts'
        ]
    ],
    'content_gis_admin' => [
        'id'          => 'content_gis_admin',
        'name'        => 'Content / GIS admin',
        'badgeColor'  => 'rose',
        'description' => 'Localities, maps, media and project information.',
        'level'       => 2,
        'dashboardRoute' => '/portal/gis',
        'defaultPermissions' => [
            'gis_content', 'localities_maps', 'media_assets', 'project_information'
        ]
    ],
    'buyer' => [
        'id'          => 'buyer',
        'name'        => 'Registered User / Buyer',
        'badgeColor'  => 'slate',
        'description' => 'Standard registered user: view properties, edit profile, history, share, search and message.',
        'level'       => 4,
        'dashboardRoute' => '/profile',
        'defaultPermissions' => [
            'view_properties', 'edit_profile', 'view_history', 'share_property', 'search_properties', 'send_messages'
        ]
    ],
    'public_visitor' => [
        'id'          => 'public_visitor',
        'name'        => 'Public visitor',
        'badgeColor'  => 'slate',
        'description' => 'Browse permitted public project information.',
        'level'       => 4,
        'dashboardRoute' => '/home',
        'defaultPermissions' => [
            'public_browse'
        ]
    ]
];

// Explicit Granular Permissions Catalog
$PERMISSIONS_CATALOG = [
    ['key' => 'all_access',         'label' => 'Full Platform Access',             'category' => 'Governance', 'desc' => 'Unrestricted super admin authority across entire system'],
    ['key' => 'role_governance',    'label' => 'User & Role Provisioning',         'category' => 'Governance', 'desc' => 'Create, edit, authorize and revoke team member roles'],
    ['key' => 'developer_access',   'label' => 'Developer Company & Projects',     'category' => 'Developer',  'desc' => 'Access only authorised company portfolio and inventory'],
    ['key' => 'sales_leads',        'label' => 'Assigned Leads & Follow-ups',      'category' => 'Sales',      'desc' => 'Manage assigned buyer leads and customer follow-ups'],
    ['key' => 'advisory_sessions',  'label' => 'Advisory Sessions & Advice',       'category' => 'Advisory',   'desc' => 'Manage buyer advisory sessions and recommendations'],
    ['key' => 'site_visits',        'label' => 'Site Visits & Coordination',       'category' => 'Operations', 'desc' => 'Manage scheduled property site visits and field coordination'],
    ['key' => 'finance_payments',   'label' => 'Payments, Subscriptions & Comm',   'category' => 'Finance',    'desc' => 'Manage payments, subscription plans, and commission payouts'],
    ['key' => 'gis_content',        'label' => 'Localities, Maps & Media',         'category' => 'GIS/Media',  'desc' => 'Manage localities, GIS maps, media assets, and project info'],
    ['key' => 'view_properties',    'label' => 'View Properties',                  'category' => 'User',       'desc' => 'Browse and inspect property listings and details'],
    ['key' => 'edit_profile',       'label' => 'Edit Own Profile',                 'category' => 'User',       'desc' => 'Update own name, email, phone and preferences'],
    ['key' => 'view_history',       'label' => 'View Browsing History',            'category' => 'User',       'desc' => 'View and clear own property view history'],
    ['key' => 'share_property',     'label' => 'Share Properties',                 'category' => 'User',       'desc' => 'Share property dossiers and links'],
    ['key' => 'search_properties',  'label' => 'Search Properties',                'category' => 'User',       'desc' => 'Use search bar, filters, and save searches'],
    ['key' => 'send_messages',      'label' => 'Send Inquiries & Messages',        'category' => 'User',       'desc' => 'Message developers/concierge or request callbacks'],
    ['key' => 'public_browse',      'label' => 'Permitted Public Information',      'category' => 'Public',     'desc' => 'Browse verified public marketplace dossiers']
];

// -------------------------------------------------------------
// Helper: Verify Super Admin Request
// -------------------------------------------------------------
function getRequesterAdmin(PDO $db): ?array {
    $reqAdminId = (int)($_GET['admin_id'] ?? $_POST['admin_id'] ?? 0);

    if ($reqAdminId > 0) {
        $stmt = $db->prepare("SELECT id, name, email, role, status FROM users WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $reqAdminId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row) return $row;
    }

    $stmt = $db->query("SELECT id, name, email, role, status FROM users WHERE id = 104 OR role = 'super_admin' ORDER BY id DESC LIMIT 1");
    return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
}

function logRoleAudit(PDO $db, int $adminId, string $actionType, string $notes, int $targetUserId, string $targetUserName): void {
    try {
        $aStmt = $db->prepare("SELECT name FROM users WHERE id = ? LIMIT 1");
        $aStmt->execute([$adminId]);
        $adminName = (string)($aStmt->fetchColumn() ?: 'Super Admin');

        $logStmt = $db->prepare("
            INSERT INTO admin_activity_logs (admin_id, admin_name, action_type, notes, target_user_id, target_user_name)
            VALUES (:aid, :aname, :atype, :notes, :tuid, :tuname)
        ");
        $logStmt->execute([
            ':aid'    => $adminId,
            ':aname'  => $adminName,
            ':atype'  => $actionType,
            ':notes'  => $notes,
            ':tuid'   => $targetUserId,
            ':tuname' => $targetUserName
        ]);
    } catch (\Throwable $e) {
    }
}

function generateDeveloperSlugForRoles(PDO $db, string $name): string {
    $base = strtolower(trim(preg_replace('/[^a-zA-Z0-9]+/', '-', $name), '-'));
    if ($base === '') $base = 'developer';
    $slug = $base;
    $i = 2;
    $chk = $db->prepare("SELECT id FROM developers WHERE slug = ? LIMIT 1");
    while (true) {
        $chk->execute([$slug]);
        if (!$chk->fetch()) return $slug;
        $slug = $base . '-' . $i;
        $i++;
    }
}

// -------------------------------------------------------------
// GET: Fetch Staff / Users by Specified Roles
// -------------------------------------------------------------
if ($method === 'GET') {
    $requester = getRequesterAdmin($db);
    
    $search = trim($_GET['q'] ?? '');
    $roleFilter = trim($_GET['role'] ?? 'all');
    $statusFilter = trim($_GET['status'] ?? 'all');

    $validRoles = array_keys($ROLES_CATALOG);

    $where = ["role IN ('" . implode("','", $validRoles) . "')"];
    $params = [];

    if ($roleFilter !== 'all' && !empty($roleFilter)) {
        $where[] = "role = :rf";
        $params[':rf'] = $roleFilter;
    }

    if ($statusFilter !== 'all' && !empty($statusFilter)) {
        $where[] = "status = :sf";
        $params[':sf'] = $statusFilter;
    }

    if (!empty($search)) {
        $where[] = "(name LIKE :q OR email LIKE :q OR phone LIKE :q OR designation LIKE :q OR department LIKE :q)";
        $params[':q'] = "%{$search}%";
    }

    $whereSql = implode(' AND ', $where);

    $stmt = $db->prepare("
        SELECT 
            u.id, u.name, u.email, u.phone, u.role, u.department, u.designation, 
            u.status, u.permissions, u.developer_id, u.created_by, u.last_login_at, u.created_at,
            d.name AS developer_name, d.rera_number AS developer_rera, d.logo_url AS developer_logo
        FROM users u
        LEFT JOIN developers d ON d.id = u.developer_id
        WHERE " . str_replace(
            ['role IN', 'role =', 'status =', '(name LIKE'],
            ['u.role IN', 'u.role =', 'u.status =', '(u.name LIKE'],
            $whereSql
        ) . "
        ORDER BY 
            CASE u.role 
                WHEN 'super_admin' THEN 1 
                WHEN 'developer' THEN 2 
                WHEN 'sales_executive' THEN 3 
                WHEN 'property_advisor' THEN 4 
                WHEN 'operations_executive' THEN 5 
                WHEN 'finance_admin' THEN 6 
                WHEN 'content_gis_admin' THEN 7 
                ELSE 8 
            END, u.id ASC
    ");
    $stmt->execute($params);
    $rawUsers = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $users = array_map(function($u) use ($ROLES_CATALOG) {
        $roleInfo = $ROLES_CATALOG[$u['role']] ?? [
            'id' => $u['role'],
            'name' => ucfirst(str_replace('_', ' ', $u['role'])),
            'badgeColor' => 'slate',
            'description' => 'Platform Role'
        ];

        $perms = [];
        if (!empty($u['permissions'])) {
            $decoded = json_decode($u['permissions'], true);
            if (is_array($decoded)) {
                $perms = $decoded;
            }
        }
        if (empty($perms) && isset($roleInfo['defaultPermissions'])) {
            $perms = $roleInfo['defaultPermissions'];
        }

        return [
            'id'             => (int)$u['id'],
            'name'           => $u['name'],
            'email'          => $u['email'],
            'phone'          => $u['phone'] ?: '—',
            'role'           => $u['role'],
            'roleName'       => $roleInfo['name'],
            'badgeColor'     => $roleInfo['badgeColor'],
            'department'     => $u['department'] ?: 'FindAPlot.in Workspace',
            'designation'    => $u['designation'] ?: $roleInfo['name'],
            'status'         => $u['status'] ?: 'active',
            'developerId'    => !empty($u['developer_id']) ? (int)$u['developer_id'] : null,
            'developerName'  => $u['developer_name'] ?? '',
            'developerRera'  => $u['developer_rera'] ?? '',
            'permissions'    => $perms,
            'avatarInitials' => strtoupper(substr(trim($u['name']), 0, 2)),
            'lastLogin'      => $u['last_login_at'] ? date('d M Y, h:i A', strtotime($u['last_login_at'])) : 'Active workspace',
            'createdAt'      => date('d M Y', strtotime($u['created_at']))
        ];
    }, $rawUsers);

    // Compute KPI stats
    $statsStmt = $db->query("
        SELECT 
            COUNT(*) AS total_staff,
            SUM(CASE WHEN role = 'super_admin' THEN 1 ELSE 0 END) AS super_admins,
            SUM(CASE WHEN role = 'developer' THEN 1 ELSE 0 END) AS developers,
            SUM(CASE WHEN role = 'sales_executive' THEN 1 ELSE 0 END) AS sales_executives,
            SUM(CASE WHEN role = 'property_advisor' THEN 1 ELSE 0 END) AS property_advisors,
            SUM(CASE WHEN role = 'operations_executive' THEN 1 ELSE 0 END) AS operations_executives,
            SUM(CASE WHEN role = 'finance_admin' THEN 1 ELSE 0 END) AS finance_admins,
            SUM(CASE WHEN role = 'content_gis_admin' THEN 1 ELSE 0 END) AS content_gis_admins,
            SUM(CASE WHEN role = 'public_visitor' THEN 1 ELSE 0 END) AS public_visitors,
            SUM(CASE WHEN status = 'active' OR status IS NULL THEN 1 ELSE 0 END) AS active_accounts
        FROM users
        WHERE role IN ('" . implode("','", $validRoles) . "')
    ");
    $stats = $statsStmt->fetch(PDO::FETCH_ASSOC);

    $developersList = [];
    try {
        $devStmt = $db->query("SELECT id, name, slug, rera_number, corporate_office, logo_url, website_url FROM developers ORDER BY name ASC");
        $developersList = array_map(function($d) {
            return [
                'id'              => (int)$d['id'],
                'name'            => $d['name'],
                'slug'            => $d['slug'] ?? '',
                'reraNumber'      => $d['rera_number'] ?? '',
                'corporateOffice' => $d['corporate_office'] ?? '',
                'logoUrl'         => $d['logo_url'] ?? '',
                'websiteUrl'      => $d['website_url'] ?? '',
            ];
        }, $devStmt->fetchAll(PDO::FETCH_ASSOC));
    } catch (\Throwable $ignore) {}

    Response::success([
        'requester' => [
            'id'          => (int)($requester['id'] ?? 104),
            'name'        => $requester['name'] ?? 'Benny',
            'role'        => $requester['role'] ?? 'super_admin',
            'isSuperAdmin'=> in_array($requester['role'] ?? '', ['super_admin'], true) || ($requester['id'] ?? 0) === 104
        ],
        'stats' => [
            'totalStaff'           => (int)($stats['total_staff'] ?? 0),
            'superAdmins'          => (int)($stats['super_admins'] ?? 0),
            'developers'           => (int)($stats['developers'] ?? 0),
            'salesExecutives'      => (int)($stats['sales_executives'] ?? 0),
            'propertyAdvisors'     => (int)($stats['property_advisors'] ?? 0),
            'operationsExecutives' => (int)($stats['operations_executives'] ?? 0),
            'financeAdmins'        => (int)($stats['finance_admins'] ?? 0),
            'contentGisAdmins'     => (int)($stats['content_gis_admins'] ?? 0),
            'publicVisitors'       => (int)($stats['public_visitors'] ?? 0),
            'activeAccounts'       => (int)($stats['active_accounts'] ?? 0)
        ],
        'users'                => $users,
        'developers'           => $developersList,
        'availableRoles'       => array_values($ROLES_CATALOG),
        'availablePermissions' => $PERMISSIONS_CATALOG
    ], 'Administrative staff and roles fetched successfully');
}

// -------------------------------------------------------------
// POST: Provision New User with Specified Role
// -------------------------------------------------------------
if ($method === 'POST') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        Response::error('Invalid JSON payload provided', 400);
    }

    $name        = trim((string)($input['name'] ?? ''));
    $email       = strtolower(trim((string)($input['email'] ?? '')));
    $phone       = trim((string)($input['phone'] ?? ''));
    $role        = trim((string)($input['role'] ?? 'sales_executive'));
    $password    = trim((string)($input['password'] ?? ''));
    $department  = trim((string)($input['department'] ?? ''));
    $designation = trim((string)($input['designation'] ?? ''));
    $permissions = $input['permissions'] ?? [];
    $adminId     = (int)($input['creator_admin_id'] ?? 104);
    $developerId = (int)($input['developer_id'] ?? 0);
    $newCompany  = is_array($input['new_company'] ?? null) ? $input['new_company'] : null;

    if (empty($name)) {
        Response::error('User full name is mandatory', 400);
    }
    if (empty($email) || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        Response::error('Valid official email address is required', 400);
    }

    // Role validation
    if (!isset($ROLES_CATALOG[$role])) {
        Response::error("Unrecognized role '{$role}'. Please select an authorized platform role.", 400);
    }

    // Developer-specific validation & company provisioning
    $companyName = '';
    if ($role === 'developer') {
        $phoneDigits = preg_replace('/[^\d]/', '', $phone);
        $last10 = strlen($phoneDigits) > 10 ? substr($phoneDigits, -10) : $phoneDigits;
        if (strlen($last10) < 10) {
            Response::error('A valid 10-digit unique mobile number is mandatory for Developer OTP login.', 400);
        }

        // Enforce unique mobile number across users
        $phoneDupStmt = $db->prepare("
            SELECT id, email FROM users
            WHERE REPLACE(REPLACE(REPLACE(COALESCE(phone, ''), ' ', ''), '-', ''), '+', '') LIKE ?
            LIMIT 1
        ");
        $phoneDupStmt->execute(["%{$last10}"]);
        $phoneDup = $phoneDupStmt->fetch(PDO::FETCH_ASSOC);
        if ($phoneDup && strtolower((string)($phoneDup['email'] ?? '')) !== $email) {
            Response::error('This mobile number is already registered to another user account.', 409);
        }

        // Inline company creation or link to existing developer
        if ($newCompany && !empty(trim((string)($newCompany['name'] ?? '')))) {
            $compName = trim((string)$newCompany['name']);
            $compRera = trim((string)($newCompany['rera_number'] ?? $newCompany['reraNumber'] ?? ''));
            $compOffice = trim((string)($newCompany['corporate_office'] ?? $newCompany['corporateOffice'] ?? ''));
            $compLogo = trim((string)($newCompany['logo_url'] ?? $newCompany['logoUrl'] ?? ''));
            $compWeb = trim((string)($newCompany['website_url'] ?? $newCompany['websiteUrl'] ?? ''));

            $dupComp = $db->prepare("SELECT id, name FROM developers WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1");
            $dupComp->execute([$compName]);
            $existingComp = $dupComp->fetch(PDO::FETCH_ASSOC);
            if ($existingComp) {
                $developerId = (int)$existingComp['id'];
                $companyName = (string)$existingComp['name'];
            } else {
                $slug = generateDeveloperSlugForRoles($db, $compName);
                $insComp = $db->prepare("
                    INSERT INTO developers (name, slug, rera_number, corporate_office, logo_url, website_url, contact_email, contact_phone)
                    VALUES (:name, :slug, :rera, :office, :logo, :web, :cemail, :cphone)
                ");
                $insComp->execute([
                    ':name'   => $compName,
                    ':slug'   => $slug,
                    ':rera'   => $compRera ?: null,
                    ':office' => $compOffice ?: null,
                    ':logo'   => $compLogo ?: null,
                    ':web'    => $compWeb ?: null,
                    ':cemail' => $email,
                    ':cphone' => $phone,
                ]);
                $developerId = (int)$db->lastInsertId();
                $companyName = $compName;
                logRoleAudit($db, $adminId, 'create_developer_company', "Created new builder company '{$compName}' (ID: {$developerId}, RERA: " . ($compRera ?: 'N/A') . ")", $developerId, $compName);
            }
        } elseif ($developerId > 0) {
            $dChk = $db->prepare("SELECT id, name FROM developers WHERE id = ? LIMIT 1");
            $dChk->execute([$developerId]);
            $dRow = $dChk->fetch(PDO::FETCH_ASSOC);
            if (!$dRow) {
                Response::error('Selected builder company was not found.', 404);
            }
            $companyName = (string)$dRow['name'];
        } else {
            Response::error('Please select an existing builder company or create a new one.', 400);
        }

        if (!empty($password) && strlen($password) < 4) {
            Response::error('Initial password must be at least 4 characters if provided.', 400);
        }
    } else {
        if (empty($password)) {
            Response::error('Initial secure password is required', 400);
        }
        if (strlen($password) < 4) {
            Response::error('Password must be at least 4 characters in length', 400);
        }
    }

    // Check if user email already exists
    $checkStmt = $db->prepare("SELECT id, role, name FROM users WHERE LOWER(email) = :e LIMIT 1");
    $checkStmt->execute([':e' => $email]);
    $existing = $checkStmt->fetch(PDO::FETCH_ASSOC);

    $effectivePassword = !empty($password) ? $password : bin2hex(random_bytes(12));
    $bcrypt = password_hash($effectivePassword, PASSWORD_BCRYPT);
    $effectivePerms = !empty($permissions) ? array_values($permissions) : $ROLES_CATALOG[$role]['defaultPermissions'];
    $permissionsJson = json_encode($effectivePerms);
    $effectiveDept = $department ?: ($companyName ? "{$companyName} Workspace" : ($ROLES_CATALOG[$role]['name'] . ' Department'));
    $effectiveDesig = $designation ?: $ROLES_CATALOG[$role]['name'];

    if ($existing) {
        // Upgrade existing user to role
        $updateStmt = $db->prepare("
            UPDATE users 
            SET name = :name,
                phone = :phone,
                role = :role,
                developer_id = :dev_id,
                department = :dept,
                designation = :desig,
                permissions = :perms,
                password_hash = :hash,
                status = 'active'
            WHERE id = :id
        ");
        $updateStmt->execute([
            ':name'   => $name,
            ':phone'  => $phone ?: null,
            ':role'   => $role,
            ':dev_id' => $developerId > 0 ? $developerId : null,
            ':dept'   => $effectiveDept,
            ':desig'  => $effectiveDesig,
            ':perms'  => $permissionsJson,
            ':hash'   => $bcrypt,
            ':id'     => $existing['id']
        ]);
        $newUserId = (int)$existing['id'];
        $actionDesc = "Provisioned user '{$name}' (ID: {$newUserId}) with role {$ROLES_CATALOG[$role]['name']}" . ($companyName ? " for company '{$companyName}'" : '');
    } else {
        // Insert new user
        $insertStmt = $db->prepare("
            INSERT INTO users (name, email, phone, role, developer_id, department, designation, permissions, password_hash, status, points_balance, created_by)
            VALUES (:name, :email, :phone, :role, :dev_id, :dept, :desig, :perms, :hash, 'active', 5000, :cby)
        ");
        $insertStmt->execute([
            ':name'   => $name,
            ':email'  => $email,
            ':phone'  => $phone ?: null,
            ':role'   => $role,
            ':dev_id' => $developerId > 0 ? $developerId : null,
            ':dept'   => $effectiveDept,
            ':desig'  => $effectiveDesig,
            ':perms'  => $permissionsJson,
            ':hash'   => $bcrypt,
            ':cby'    => $adminId
        ]);
        $newUserId = (int)$db->lastInsertId();
        $actionDesc = "Provisioned new {$ROLES_CATALOG[$role]['name']} account for '{$name}' ({$email})" . ($companyName ? " linked to '{$companyName}'" : '');
    }

    logRoleAudit($db, $adminId, 'provision_role', $actionDesc, $newUserId, $name);

    Response::success([
        'userId'        => $newUserId,
        'name'          => $name,
        'email'         => $email,
        'phone'         => $phone,
        'role'          => $role,
        'roleName'      => $ROLES_CATALOG[$role]['name'],
        'developerId'   => $developerId > 0 ? $developerId : null,
        'developerName' => $companyName,
        'status'        => 'active'
    ], "{$ROLES_CATALOG[$role]['name']} '{$name}' provisioned successfully!");
}

// -------------------------------------------------------------
// PUT: Update Role, Permissions, Status, Company, or Force Logout
// -------------------------------------------------------------
if ($method === 'PUT') {
    $input = json_decode(file_get_contents('php://input'), true);
    if (!$input) {
        Response::error('Invalid JSON payload provided', 400);
    }

    $targetId     = (int)($input['id'] ?? 0);
    $name         = trim((string)($input['name'] ?? ''));
    $phone        = trim((string)($input['phone'] ?? ''));
    $role         = trim((string)($input['role'] ?? ''));
    $department   = trim((string)($input['department'] ?? ''));
    $designation  = trim((string)($input['designation'] ?? ''));
    $status       = trim((string)($input['status'] ?? ''));
    $newPassword  = trim((string)($input['new_password'] ?? ''));
    $permissions  = $input['permissions'] ?? null;
    $developerId  = array_key_exists('developer_id', $input) ? (int)$input['developer_id'] : null;
    $forceLogout  = !empty($input['force_logout']);
    $adminId      = (int)($input['updater_admin_id'] ?? 104);

    if ($targetId <= 0) {
        Response::error('Target user ID is required for updating', 400);
    }

    $userStmt = $db->prepare("SELECT id, name, email, phone, role, status, developer_id FROM users WHERE id = :id LIMIT 1");
    $userStmt->execute([':id' => $targetId]);
    $user = $userStmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        Response::error('User not found', 404);
    }

    $updates = [];
    $params = [':id' => $targetId];
    $auditNotes = [];

    if (!empty($name)) {
        $updates[] = 'name = :name';
        $params[':name'] = $name;
    }
    if (!empty($phone)) {
        $phoneDigits = preg_replace('/[^\d]/', '', $phone);
        $last10 = strlen($phoneDigits) > 10 ? substr($phoneDigits, -10) : $phoneDigits;
        if (strlen($last10) >= 10) {
            $dupStmt = $db->prepare("
                SELECT id FROM users
                WHERE id != :self_id
                  AND REPLACE(REPLACE(REPLACE(COALESCE(phone, ''), ' ', ''), '-', ''), '+', '') LIKE :p
                LIMIT 1
            ");
            $dupStmt->execute([':self_id' => $targetId, ':p' => "%{$last10}"]);
            if ($dupStmt->fetch()) {
                Response::error('This mobile number is already assigned to another account.', 409);
            }
        }
        $updates[] = 'phone = :phone';
        $params[':phone'] = $phone;
    }
    if (!empty($role) && isset($ROLES_CATALOG[$role])) {
        $updates[] = 'role = :role';
        $params[':role'] = $role;
    }
    if ($developerId !== null && $developerId > 0 && $developerId !== (int)($user['developer_id'] ?? 0)) {
        $dChk = $db->prepare("SELECT id, name FROM developers WHERE id = ? LIMIT 1");
        $dChk->execute([$developerId]);
        $newDev = $dChk->fetch(PDO::FETCH_ASSOC);
        if (!$newDev) {
            Response::error('Target builder company not found.', 404);
        }
        $updates[] = 'developer_id = :dev_id';
        $params[':dev_id'] = $developerId;
        $auditNotes[] = "Reassigned company to '{$newDev['name']}' (ID: {$developerId})";
    }
    if (!empty($department)) {
        $updates[] = 'department = :department';
        $params[':department'] = $department;
    }
    if (!empty($designation)) {
        $updates[] = 'designation = :designation';
        $params[':designation'] = $designation;
    }
    if (!empty($status) && in_array($status, ['active', 'inactive', 'suspended'], true)) {
        $updates[] = 'status = :status';
        $params[':status'] = $status;
        if ($status !== ($user['status'] ?? 'active')) {
            $auditNotes[] = "Changed account status to '{$status}'";
        }
        if (in_array($status, ['suspended', 'inactive'], true)) {
            $forceLogout = true;
        }
    }
    if (!empty($newPassword)) {
        $updates[] = 'password_hash = :hash';
        $params[':hash'] = password_hash($newPassword, PASSWORD_BCRYPT);
        $auditNotes[] = 'Updated password';
    }
    if ($permissions !== null && is_array($permissions)) {
        $updates[] = 'permissions = :perms';
        $params[':perms'] = json_encode(array_values($permissions));
    }
    if ($forceLogout) {
        $updates[] = 'token_version = COALESCE(token_version, 1) + 1';
        $auditNotes[] = 'Forced session logout (invalidated active JWT tokens)';
    }

    if (empty($updates)) {
        Response::error('No fields provided for update', 400);
    }

    $sql = "UPDATE users SET " . implode(', ', $updates) . " WHERE id = :id";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);

    if (!empty($auditNotes)) {
        logRoleAudit($db, $adminId, 'update_role_lifecycle', implode('; ', $auditNotes) . " for '{$user['name']}' (ID: {$targetId})", $targetId, (string)$user['name']);
    }

    Response::success([
        'id'     => $targetId,
        'status' => 'updated'
    ], $forceLogout && count($updates) === 1
        ? "All active sessions for '{$user['name']}' have been logged out."
        : "User record for '{$user['name']}' updated successfully.");
}

// -------------------------------------------------------------
// DELETE: Suspend / Revoke Role
// -------------------------------------------------------------
if ($method === 'DELETE') {
    $targetId = (int)($_GET['id'] ?? 0);
    $adminId  = (int)($_GET['admin_id'] ?? 104);

    if ($targetId <= 0) {
        Response::error('Target user ID is required', 400);
    }

    // Safety: Prevent deleting Super Admin Benny
    if ($targetId === 104 || $targetId === 103) {
        Response::error('Platform safety violation: Super Administrator accounts cannot be revoked', 403);
    }

    $uStmt = $db->prepare("SELECT name, role FROM users WHERE id = ? LIMIT 1");
    $uStmt->execute([$targetId]);
    $targetUser = $uStmt->fetch(PDO::FETCH_ASSOC);

    // Mark user inactive and invalidate all active tokens
    $stmt = $db->prepare("UPDATE users SET status = 'inactive', token_version = COALESCE(token_version, 1) + 1 WHERE id = :id");
    $stmt->execute([':id' => $targetId]);

    logRoleAudit($db, $adminId, 'revoke_role', "Revoked access and invalidated sessions for '" . ($targetUser['name'] ?? "User #{$targetId}") . "'", $targetId, (string)($targetUser['name'] ?? ''));

    Response::success(['id' => $targetId], 'User access has been suspended/deactivated.');
}

Response::error('Method not allowed', 405);
