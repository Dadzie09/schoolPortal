const bcrypt = require("bcrypt");
const db = require("./db");

const TABLE_QUERIES = [
    `CREATE TABLE IF NOT EXISTS \`platform_admins\` (
      \`platform_admin_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`full_name\` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`email\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`password_hash\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`status\` enum('active','disabled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`failed_attempts\` tinyint unsigned NOT NULL DEFAULT '0',
      \`locked_until\` timestamp NULL DEFAULT NULL,
      PRIMARY KEY (\`platform_admin_id\`),
      UNIQUE KEY \`email\` (\`email\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`platform_settings\` (
      \`setting_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`terms_version\` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`terms_text\` longtext COLLATE utf8mb4_unicode_ci NOT NULL,
      \`updated_by\` int unsigned NOT NULL,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`setting_id\`),
      UNIQUE KEY \`uq_platform_terms_version\` (\`terms_version\`),
      KEY \`fk_platform_settings_admin\` (\`updated_by\`),
      CONSTRAINT \`fk_platform_settings_admin\` FOREIGN KEY (\`updated_by\`) REFERENCES \`platform_admins\` (\`platform_admin_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`schools\` (
      \`school_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_name\` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`school_slug\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`status\` enum('active','suspended') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`hide_results_when_owing\` tinyint(1) NOT NULL DEFAULT '0',
      \`classroom_enabled\` tinyint(1) NOT NULL DEFAULT '0',
      \`badge_url\` mediumtext COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      PRIMARY KEY (\`school_id\`),
      UNIQUE KEY \`school_slug\` (\`school_slug\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`users\` (
      \`user_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`full_name\` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`email\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`password_hash\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`role\` enum('school_admin','teacher') COLLATE utf8mb4_unicode_ci NOT NULL,
      \`status\` enum('active','disabled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`failed_attempts\` tinyint unsigned NOT NULL DEFAULT '0',
      \`locked_until\` timestamp NULL DEFAULT NULL,
      PRIMARY KEY (\`user_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`email\`),
      UNIQUE KEY \`uq_users_school_user\` (\`school_id\`,\`user_id\`),
      CONSTRAINT \`fk_users_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classes\` (
      \`class_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_name\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`sort_order\` int unsigned NOT NULL DEFAULT '0',
      \`next_class_id\` int DEFAULT NULL,
      PRIMARY KEY (\`class_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`class_name\`),
      UNIQUE KEY \`uq_classes_school_class\` (\`school_id\`,\`class_id\`),
      CONSTRAINT \`fk_classes_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`subjects\` (
      \`subject_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`subject_name\` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`subject_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`subject_name\`),
      UNIQUE KEY \`uq_subjects_school_subject\` (\`school_id\`,\`subject_id\`),
      CONSTRAINT \`fk_subjects_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`terms\` (
      \`term_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`academic_year\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`term_number\` tinyint unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`is_current\` tinyint(1) NOT NULL DEFAULT '0',
      \`current_marker\` tinyint GENERATED ALWAYS AS (if((\`is_current\` = 1),1,NULL)) STORED,
      PRIMARY KEY (\`term_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`academic_year\`,\`term_number\`),
      UNIQUE KEY \`uq_terms_school_term\` (\`school_id\`,\`term_id\`),
      UNIQUE KEY \`uq_terms_one_current\` (\`school_id\`,\`current_marker\`),
      CONSTRAINT \`fk_terms_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`chk_term_number\` CHECK ((\`term_number\` between 1 and 3))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`parent_accounts\` (
      \`parent_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`parent_name\` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`phone\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`pin_hash\` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`status\` enum('active','disabled') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`failed_attempts\` tinyint unsigned NOT NULL DEFAULT '0',
      \`locked_until\` timestamp NULL DEFAULT NULL,
      PRIMARY KEY (\`parent_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`phone\`),
      UNIQUE KEY \`uq_parents_school_parent\` (\`school_id\`,\`parent_id\`),
      CONSTRAINT \`fk_parent_accounts_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`grading_settings\` (
      \`grading_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`max_class_score\` decimal(5,2) NOT NULL DEFAULT '30.00',
      \`max_exam_score\` decimal(5,2) NOT NULL DEFAULT '70.00',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`grading_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`),
      CONSTRAINT \`fk_grading_settings_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`grade_bands\` (
      \`band_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`grading_id\` int unsigned NOT NULL,
      \`min_score\` decimal(5,2) NOT NULL,
      \`max_score\` decimal(5,2) NOT NULL,
      \`grade\` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`remark\` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`sort_order\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`band_id\`),
      UNIQUE KEY \`grading_id\` (\`grading_id\`,\`grade\`),
      UNIQUE KEY \`grading_id_2\` (\`grading_id\`,\`sort_order\`),
      CONSTRAINT \`fk_grade_bands_settings\` FOREIGN KEY (\`grading_id\`) REFERENCES \`grading_settings\` (\`grading_id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`chk_grade_scores\` CHECK ((\`min_score\` <= \`max_score\`))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`class_subjects\` (
      \`class_subject_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`subject_id\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`class_subject_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`class_id\`,\`subject_id\`),
      KEY \`fk_class_subjects_school_subject\` (\`school_id\`,\`subject_id\`),
      CONSTRAINT \`fk_class_subjects_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`) ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT \`fk_class_subjects_school_subject\` FOREIGN KEY (\`school_id\`, \`subject_id\`) REFERENCES \`subjects\` (\`school_id\`, \`subject_id\`) ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`teacher_assignments\` (
      \`assignment_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`teacher_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`subject_id\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`assignment_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`teacher_id\`,\`class_id\`,\`subject_id\`),
      KEY \`fk_assignments_teacher\` (\`teacher_id\`),
      KEY \`fk_assignments_class\` (\`class_id\`),
      KEY \`fk_assignments_subject\` (\`subject_id\`),
      KEY \`fk_assignments_school_class\` (\`school_id\`,\`class_id\`),
      KEY \`fk_assignments_school_subject\` (\`school_id\`,\`subject_id\`),
      CONSTRAINT \`fk_assignments_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_assignments_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_assignments_school_subject\` FOREIGN KEY (\`school_id\`, \`subject_id\`) REFERENCES \`subjects\` (\`school_id\`, \`subject_id\`),
      CONSTRAINT \`fk_assignments_school_teacher\` FOREIGN KEY (\`school_id\`, \`teacher_id\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`students\` (
      \`student_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`parent_id\` int unsigned NOT NULL,
      \`student_name\` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`section\` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`status\` enum('active','inactive') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'active',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`student_id\`),
      UNIQUE KEY \`uq_students_school_student\` (\`school_id\`,\`student_id\`),
      KEY \`fk_students_class\` (\`class_id\`),
      KEY \`fk_students_parent\` (\`parent_id\`),
      KEY \`fk_students_school_class\` (\`school_id\`,\`class_id\`),
      KEY \`fk_students_school_parent\` (\`school_id\`,\`parent_id\`),
      CONSTRAINT \`fk_students_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_students_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_students_school_parent\` FOREIGN KEY (\`school_id\`, \`parent_id\`) REFERENCES \`parent_accounts\` (\`school_id\`, \`parent_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`promotion_history\` (
      \`promotion_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`batch_id\` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`from_class_id\` int unsigned NOT NULL,
      \`to_class_id\` int unsigned NOT NULL,
      \`promoted_by\` int unsigned NOT NULL,
      \`promoted_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`reversed_at\` timestamp NULL DEFAULT NULL,
      PRIMARY KEY (\`promotion_id\`),
      KEY \`fk_promotion_from_class\` (\`from_class_id\`),
      KEY \`fk_promotion_to_class\` (\`to_class_id\`),
      KEY \`fk_promotion_user\` (\`promoted_by\`),
      KEY \`idx_promotion_batch\` (\`batch_id\`),
      KEY \`idx_promotion_student\` (\`student_id\`),
      KEY \`fk_promotion_school_student\` (\`school_id\`,\`student_id\`),
      KEY \`fk_promotion_school_from_class\` (\`school_id\`,\`from_class_id\`),
      KEY \`fk_promotion_school_to_class\` (\`school_id\`,\`to_class_id\`),
      KEY \`fk_promotion_school_user\` (\`school_id\`,\`promoted_by\`),
      CONSTRAINT \`fk_promotion_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_promotion_school_from_class\` FOREIGN KEY (\`school_id\`, \`from_class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_promotion_school_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`),
      CONSTRAINT \`fk_promotion_school_to_class\` FOREIGN KEY (\`school_id\`, \`to_class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_promotion_school_user\` FOREIGN KEY (\`school_id\`, \`promoted_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`scores\` (
      \`score_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`subject_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned NOT NULL,
      \`teacher_id\` int unsigned NOT NULL,
      \`class_score\` decimal(5,2) NOT NULL DEFAULT '0.00',
      \`exam_score\` decimal(5,2) NOT NULL DEFAULT '0.00',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`score_id\`),
      UNIQUE KEY \`student_id\` (\`student_id\`,\`subject_id\`,\`term_id\`),
      KEY \`fk_scores_subject\` (\`subject_id\`),
      KEY \`fk_scores_term\` (\`term_id\`),
      KEY \`fk_scores_teacher\` (\`teacher_id\`),
      KEY \`fk_scores_school_student\` (\`school_id\`,\`student_id\`),
      KEY \`fk_scores_school_subject\` (\`school_id\`,\`subject_id\`),
      KEY \`fk_scores_school_teacher\` (\`school_id\`,\`teacher_id\`),
      KEY \`fk_scores_school_term\` (\`school_id\`,\`term_id\`),
      KEY \`fk_scores_school_class\` (\`school_id\`,\`class_id\`),
      CONSTRAINT \`fk_scores_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`) ON DELETE RESTRICT ON UPDATE CASCADE,
      CONSTRAINT \`fk_scores_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_scores_school_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`),
      CONSTRAINT \`fk_scores_school_subject\` FOREIGN KEY (\`school_id\`, \`subject_id\`) REFERENCES \`subjects\` (\`school_id\`, \`subject_id\`),
      CONSTRAINT \`fk_scores_school_teacher\` FOREIGN KEY (\`school_id\`, \`teacher_id\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`),
      CONSTRAINT \`fk_scores_school_term\` FOREIGN KEY (\`school_id\`, \`term_id\`) REFERENCES \`terms\` (\`school_id\`, \`term_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`result_publications\` (
      \`publication_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned NOT NULL,
      \`status\` enum('published','unpublished') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'unpublished',
      \`published_by\` int unsigned DEFAULT NULL,
      \`published_at\` timestamp NULL DEFAULT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      \`snapshot\` json DEFAULT NULL,
      PRIMARY KEY (\`publication_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`class_id\`,\`term_id\`),
      KEY \`fk_publications_class\` (\`class_id\`),
      KEY \`fk_publications_term\` (\`term_id\`),
      KEY \`fk_publications_user\` (\`published_by\`),
      KEY \`fk_publications_school_term\` (\`school_id\`,\`term_id\`),
      KEY \`fk_publications_school_user\` (\`school_id\`,\`published_by\`),
      CONSTRAINT \`fk_publications_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_publications_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_publications_school_term\` FOREIGN KEY (\`school_id\`, \`term_id\`) REFERENCES \`terms\` (\`school_id\`, \`term_id\`),
      CONSTRAINT \`fk_publications_school_user\` FOREIGN KEY (\`school_id\`, \`published_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`result_releases\` (
      \`release_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned NOT NULL,
      \`created_by\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`release_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`student_id\`,\`term_id\`),
      KEY \`fk_releases_school_term\` (\`school_id\`,\`term_id\`),
      KEY \`fk_releases_school_user\` (\`school_id\`,\`created_by\`),
      CONSTRAINT \`fk_releases_school_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`),
      CONSTRAINT \`fk_releases_school_term\` FOREIGN KEY (\`school_id\`, \`term_id\`) REFERENCES \`terms\` (\`school_id\`, \`term_id\`),
      CONSTRAINT \`fk_releases_school_user\` FOREIGN KEY (\`school_id\`, \`created_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`school_fees\` (
      \`fee_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned NOT NULL,
      \`fee_amount\` decimal(10,2) NOT NULL DEFAULT '0.00',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`fee_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`class_id\`,\`term_id\`),
      KEY \`fk_school_fees_class\` (\`class_id\`),
      KEY \`fk_school_fees_term\` (\`term_id\`),
      KEY \`fk_school_fees_school_term\` (\`school_id\`,\`term_id\`),
      CONSTRAINT \`fk_school_fees_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_school_fees_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_school_fees_school_term\` FOREIGN KEY (\`school_id\`, \`term_id\`) REFERENCES \`terms\` (\`school_id\`, \`term_id\`),
      CONSTRAINT \`chk_fee_amount\` CHECK ((\`fee_amount\` >= 0))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`student_charges\` (
      \`charge_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`amount\` decimal(10,2) NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`charge_id\`),
      UNIQUE KEY \`student_id\` (\`student_id\`,\`term_id\`),
      KEY \`fk_charges_school_student\` (\`school_id\`,\`student_id\`),
      KEY \`fk_charges_school_term\` (\`school_id\`,\`term_id\`),
      KEY \`fk_charges_school_class\` (\`school_id\`,\`class_id\`),
      CONSTRAINT \`fk_charges_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_charges_school_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`),
      CONSTRAINT \`fk_charges_school_term\` FOREIGN KEY (\`school_id\`, \`term_id\`) REFERENCES \`terms\` (\`school_id\`, \`term_id\`),
      CONSTRAINT \`chk_charge_amount\` CHECK ((\`amount\` >= 0))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`payments\` (
      \`payment_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned NOT NULL,
      \`recorded_by\` int unsigned NOT NULL,
      \`amount\` decimal(10,2) NOT NULL,
      \`payment_date\` date NOT NULL,
      \`payment_method\` enum('cash','mobile_money','bank','cheque') COLLATE utf8mb4_unicode_ci NOT NULL,
      \`receipt_number\` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`payment_note\` text COLLATE utf8mb4_unicode_ci,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`payment_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`receipt_number\`),
      KEY \`fk_payments_student\` (\`student_id\`),
      KEY \`fk_payments_term\` (\`term_id\`),
      KEY \`fk_payments_user\` (\`recorded_by\`),
      KEY \`fk_payments_school_student\` (\`school_id\`,\`student_id\`),
      KEY \`fk_payments_school_term\` (\`school_id\`,\`term_id\`),
      KEY \`fk_payments_school_user\` (\`school_id\`,\`recorded_by\`),
      KEY \`fk_payments_school_class\` (\`school_id\`,\`class_id\`),
      CONSTRAINT \`fk_payments_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_payments_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_payments_school_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`),
      CONSTRAINT \`fk_payments_school_term\` FOREIGN KEY (\`school_id\`, \`term_id\`) REFERENCES \`terms\` (\`school_id\`, \`term_id\`),
      CONSTRAINT \`fk_payments_school_user\` FOREIGN KEY (\`school_id\`, \`recorded_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`),
      CONSTRAINT \`chk_payment_amount\` CHECK ((\`amount\` > 0))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`announcements\` (
      \`announcement_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`created_by\` int unsigned NOT NULL,
      \`class_id\` int unsigned DEFAULT NULL,
      \`title\` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`body\` text COLLATE utf8mb4_unicode_ci NOT NULL,
      \`audience\` enum('everyone','parents','teachers') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'everyone',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`announcement_id\`),
      KEY \`fk_announcements_user\` (\`created_by\`),
      KEY \`fk_announcements_class\` (\`class_id\`),
      KEY \`fk_announcements_school_class\` (\`school_id\`,\`class_id\`),
      KEY \`fk_announcements_school_user\` (\`school_id\`,\`created_by\`),
      CONSTRAINT \`fk_announcements_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_announcements_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_announcements_school_user\` FOREIGN KEY (\`school_id\`, \`created_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`school_policies\` (
      \`policy_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`updated_by\` int unsigned NOT NULL,
      \`policy_terms\` text COLLATE utf8mb4_unicode_ci,
      \`policy_fees\` text COLLATE utf8mb4_unicode_ci,
      \`policy_results\` text COLLATE utf8mb4_unicode_ci,
      \`policy_privacy\` text COLLATE utf8mb4_unicode_ci,
      \`policy_staff\` text COLLATE utf8mb4_unicode_ci,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`policy_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`),
      KEY \`fk_policies_user\` (\`updated_by\`),
      KEY \`fk_policies_school_user\` (\`school_id\`,\`updated_by\`),
      CONSTRAINT \`fk_policies_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_policies_school_user\` FOREIGN KEY (\`school_id\`, \`updated_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`terms_acceptances\` (
      \`acceptance_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`accepted_by\` int unsigned NOT NULL,
      \`terms_version\` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`accepted_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`acceptance_id\`),
      UNIQUE KEY \`school_id\` (\`school_id\`,\`terms_version\`),
      KEY \`fk_acceptances_user\` (\`accepted_by\`),
      KEY \`fk_acceptances_school_user\` (\`school_id\`,\`accepted_by\`),
      CONSTRAINT \`fk_acceptances_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_acceptances_school_user\` FOREIGN KEY (\`school_id\`, \`accepted_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`attendance\` (
      \`attendance_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned DEFAULT NULL,
      \`attendance_date\` date NOT NULL,
      \`status\` enum('present','absent') COLLATE utf8mb4_unicode_ci NOT NULL,
      \`marked_by\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`attendance_id\`),
      UNIQUE KEY \`uq_attendance_student_date\` (\`school_id\`,\`class_id\`,\`student_id\`,\`attendance_date\`),
      KEY \`fk_attendance_school_student\` (\`school_id\`,\`student_id\`),
      KEY \`fk_attendance_school_user\` (\`school_id\`,\`marked_by\`),
      CONSTRAINT \`fk_attendance_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_attendance_school_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_attendance_school_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`),
      CONSTRAINT \`fk_attendance_school_user\` FOREIGN KEY (\`school_id\`, \`marked_by\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classroom_notes\` (
      \`note_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`subject_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned DEFAULT NULL,
      \`teacher_id\` int unsigned NOT NULL,
      \`title\` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`instructions\` text COLLATE utf8mb4_unicode_ci,
      \`file_key\` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`file_name\` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`file_size\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`note_id\`),
      KEY \`idx_cn_school_class\` (\`school_id\`,\`class_id\`,\`subject_id\`),
      CONSTRAINT \`fk_cn_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_cn_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_cn_subject\` FOREIGN KEY (\`school_id\`, \`subject_id\`) REFERENCES \`subjects\` (\`school_id\`, \`subject_id\`),
      CONSTRAINT \`fk_cn_teacher\` FOREIGN KEY (\`school_id\`, \`teacher_id\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classroom_assignments\` (
      \`assignment_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`school_id\` int unsigned NOT NULL,
      \`class_id\` int unsigned NOT NULL,
      \`subject_id\` int unsigned NOT NULL,
      \`term_id\` int unsigned DEFAULT NULL,
      \`teacher_id\` int unsigned NOT NULL,
      \`title\` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL,
      \`instructions\` text COLLATE utf8mb4_unicode_ci,
      \`due_at\` datetime NOT NULL,
      \`max_attempts\` tinyint unsigned NOT NULL DEFAULT '1',
      \`show_review\` tinyint(1) NOT NULL DEFAULT '0',
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`assignment_id\`),
      KEY \`idx_ca_school_class\` (\`school_id\`,\`class_id\`,\`subject_id\`),
      CONSTRAINT \`fk_ca_school\` FOREIGN KEY (\`school_id\`) REFERENCES \`schools\` (\`school_id\`),
      CONSTRAINT \`fk_ca_class\` FOREIGN KEY (\`school_id\`, \`class_id\`) REFERENCES \`classes\` (\`school_id\`, \`class_id\`),
      CONSTRAINT \`fk_ca_subject\` FOREIGN KEY (\`school_id\`, \`subject_id\`) REFERENCES \`subjects\` (\`school_id\`, \`subject_id\`),
      CONSTRAINT \`fk_ca_teacher\` FOREIGN KEY (\`school_id\`, \`teacher_id\`) REFERENCES \`users\` (\`school_id\`, \`user_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classroom_questions\` (
      \`question_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`assignment_id\` int unsigned NOT NULL,
      \`school_id\` int unsigned NOT NULL,
      \`sort_order\` int unsigned NOT NULL,
      \`question_type\` enum('mc','written') COLLATE utf8mb4_unicode_ci NOT NULL,
      \`question_text\` text COLLATE utf8mb4_unicode_ci NOT NULL,
      \`option_a\` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`option_b\` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`option_c\` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`option_d\` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`correct_option\` char(1) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`marks\` decimal(6,2) NOT NULL DEFAULT '1.00',
      PRIMARY KEY (\`question_id\`),
      KEY \`idx_cq_assignment\` (\`assignment_id\`),
      CONSTRAINT \`fk_cq_assignment\` FOREIGN KEY (\`assignment_id\`) REFERENCES \`classroom_assignments\` (\`assignment_id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classroom_attempts\` (
      \`attempt_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`assignment_id\` int unsigned NOT NULL,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`attempt_number\` tinyint unsigned NOT NULL DEFAULT '1',
      \`status\` enum('in_progress','submitted') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'in_progress',
      \`question_order\` json NOT NULL,
      \`option_orders\` json NOT NULL,
      \`started_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`submitted_at\` timestamp NULL DEFAULT NULL,
      \`mc_score\` decimal(7,2) NOT NULL DEFAULT '0.00',
      \`written_score\` decimal(7,2) NOT NULL DEFAULT '0.00',
      \`total_score\` decimal(7,2) NOT NULL DEFAULT '0.00',
      \`written_graded\` tinyint(1) NOT NULL DEFAULT '0',
      PRIMARY KEY (\`attempt_id\`),
      UNIQUE KEY \`uq_attempt_student_num\` (\`assignment_id\`,\`student_id\`,\`attempt_number\`),
      KEY \`idx_cat_student\` (\`school_id\`,\`student_id\`),
      CONSTRAINT \`fk_cat_assignment\` FOREIGN KEY (\`assignment_id\`) REFERENCES \`classroom_assignments\` (\`assignment_id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_cat_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classroom_answers\` (
      \`answer_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`attempt_id\` int unsigned NOT NULL,
      \`question_id\` int unsigned NOT NULL,
      \`school_id\` int unsigned NOT NULL,
      \`selected_option\` char(1) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
      \`written_text\` text COLLATE utf8mb4_unicode_ci,
      \`is_correct\` tinyint(1) DEFAULT NULL,
      \`marks_awarded\` decimal(6,2) DEFAULT NULL,
      \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`answer_id\`),
      UNIQUE KEY \`uq_answer_attempt_q\` (\`attempt_id\`,\`question_id\`),
      CONSTRAINT \`fk_cans_attempt\` FOREIGN KEY (\`attempt_id\`) REFERENCES \`classroom_attempts\` (\`attempt_id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_cans_question\` FOREIGN KEY (\`question_id\`) REFERENCES \`classroom_questions\` (\`question_id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS \`classroom_reopens\` (
      \`reopen_id\` int unsigned NOT NULL AUTO_INCREMENT,
      \`assignment_id\` int unsigned NOT NULL,
      \`school_id\` int unsigned NOT NULL,
      \`student_id\` int unsigned NOT NULL,
      \`reopen_until\` datetime NOT NULL,
      \`extra_attempt\` tinyint(1) NOT NULL DEFAULT '0',
      \`reopened_by\` int unsigned NOT NULL,
      \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`reopen_id\`),
      UNIQUE KEY \`uq_reopen_student\` (\`assignment_id\`,\`student_id\`),
      CONSTRAINT \`fk_cr_assignment\` FOREIGN KEY (\`assignment_id\`) REFERENCES \`classroom_assignments\` (\`assignment_id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_cr_student\` FOREIGN KEY (\`school_id\`, \`student_id\`) REFERENCES \`students\` (\`school_id\`, \`student_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

const DEFAULT_TERMS_TEXT = `1. What this system is. This system helps your school record classes, subjects, students, scores, fees and announcements, publish results, and share results, fees and notices with parents.

2. Your school owns its data. The records your school enters belong to your school.

3. Who can see what. School administrators can see all of your school's records. A teacher can see only the classes and subjects given to them. A parent can see only their own child's published results, fees and notices. The provider's staff will open your school's records only to fix a problem or when you ask, and will keep them private.

4. Your responsibilities. Keep every password and PIN private. Create accounts only for real staff and parents, and enter accurate information. Give each parent their PIN privately, because the system shows a PIN only once. Deactivate a teacher as soon as they leave or are suspended. Check the scores and the fee records before you publish or rely on them.

5. Children's information. Information about children is sensitive. Use it only to run the school, and never for advertising. Your school is responsible for having any permission it needs from parents under Ghana's Data Protection Act, 2012 (Act 843). Tell parents what is kept and why, using the privacy notice in the Policies tab.

6. Security. Repeated wrong password or PIN tries temporarily hold the account (up to 8 hours on the 5th wrong try), and every sign-in ends after 8 hours. The provider takes reasonable steps to protect the data, but no system is perfectly secure. Report anything suspicious straight away by email.

7. Keeping records correct. A student or teacher who already has scores, payments or other records cannot be deleted. They can only be made inactive. This keeps old results and fee records correct.

8. Availability and your own copies. The provider will try to keep the system running, but cannot promise it will always be available or free of errors. Keep your own copies of important records, such as printed report cards and downloaded fee lists.

9. Support. Contact the provider by email at yconnects3@gmail.com. Please include the school name, your name, what you were doing, and a screenshot if you can.

10. Fees and stopping. Any fee for using the system is agreed separately in writing. The provider may switch off a school that does not pay or that breaks these terms. If your school stops using the system, the provider will delete your school's data when asked. Deleted data cannot be recovered.

11. Changes. These terms may change. You will be asked to accept the new version before you continue.

By ticking the box you confirm that you are allowed to accept these terms for your school.`;

async function ensureColumn(tableName, columnName, definition) {
    const [cols] = await db.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [tableName, columnName]
    );
    if (cols.length === 0) {
        await db.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`);
    }
}

async function initDb() {
    for (const sql of TABLE_QUERIES) {
        await db.query(sql);
    }

    await ensureColumn("schools", "badge_url", "mediumtext COLLATE utf8mb4_unicode_ci DEFAULT NULL");
    await ensureColumn("schools", "classroom_enabled", "tinyint(1) NOT NULL DEFAULT '0'");
    await ensureColumn("attendance", "term_id", "int unsigned DEFAULT NULL");

    const ownerEmail = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
    const ownerPassword = process.env.OWNER_PASSWORD || "";
    const ownerName = (process.env.OWNER_NAME || "Platform Owner").trim();

    if (ownerEmail && ownerPassword.length >= 8) {
        const hash = await bcrypt.hash(ownerPassword, 10);
        const [existingOwner] = await db.query(
            "SELECT platform_admin_id FROM platform_admins WHERE email = ? LIMIT 1",
            [ownerEmail]
        );

        if (existingOwner.length > 0) {
            await db.query(
                `UPDATE platform_admins
                 SET full_name = ?, password_hash = ?, status = 'active', failed_attempts = 0, locked_until = NULL
                 WHERE platform_admin_id = ?`,
                [ownerName, hash, existingOwner[0].platform_admin_id]
            );
            if (ownerEmail !== "me@example.com") {
                await db.query(
                    "UPDATE platform_admins SET status = 'disabled' WHERE email = 'me@example.com'"
                );
            }
        } else {
            const [legacy] = await db.query(
                "SELECT platform_admin_id FROM platform_admins WHERE email = 'me@example.com' LIMIT 1"
            );
            if (legacy.length > 0) {
                await db.query(
                    `UPDATE platform_admins
                     SET full_name = ?, email = ?, password_hash = ?, status = 'active', failed_attempts = 0, locked_until = NULL
                     WHERE platform_admin_id = ?`,
                    [ownerName, ownerEmail, hash, legacy[0].platform_admin_id]
                );
            } else {
                await db.query(
                    `INSERT INTO platform_admins (full_name, email, password_hash, status)
                     VALUES (?, ?, ?, 'active')`,
                    [ownerName, ownerEmail, hash]
                );
            }
        }
    }

    const [admins] = await db.query("SELECT platform_admin_id FROM platform_admins LIMIT 1");
    const adminId = admins.length > 0 ? admins[0].platform_admin_id : null;

    const [settings] = await db.query("SELECT setting_id FROM platform_settings LIMIT 1");
    if (settings.length === 0 && adminId) {
        await db.query(
            `INSERT INTO platform_settings (terms_version, terms_text, updated_by)
             VALUES ('1', ?, ?)`,
            [DEFAULT_TERMS_TEXT, adminId]
        );
    }
}

module.exports = initDb;
