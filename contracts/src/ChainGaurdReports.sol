// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract ChainGaurdReports {
    enum Status {
        Pending,
        Reviewed,
        Rejected
    }

    struct Report {
        uint256 id;
        address wallet;
        address reporter;
        string reason;
        string evidence;
        Status status;
        uint256 createdAt;
    }

    error EmptyReason();
    error InvalidWallet();
    error ReportNotFound();
    error Unauthorized();
    error InvalidStatus();

    event ReportSubmitted(
        uint256 indexed reportId,
        address indexed wallet,
        address indexed reporter,
        string reason,
        string evidence
    );
    event ReportStatusUpdated(uint256 indexed reportId, Status status);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    address public owner;
    uint256 public nextReportId = 1;

    mapping(uint256 reportId => Report report) private reports;
    mapping(address wallet => uint256[] reportIds) private reportsByWallet;
    mapping(address reporter => uint256[] reportIds) private reportsByReporter;

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor() {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    function submitReport(
        address wallet,
        string calldata reason,
        string calldata evidence
    ) external returns (uint256 reportId) {
        if (wallet == address(0)) revert InvalidWallet();
        if (bytes(reason).length == 0) revert EmptyReason();

        reportId = nextReportId++;
        reports[reportId] = Report({
            id: reportId,
            wallet: wallet,
            reporter: msg.sender,
            reason: reason,
            evidence: evidence,
            status: Status.Pending,
            createdAt: block.timestamp
        });
        reportsByWallet[wallet].push(reportId);
        reportsByReporter[msg.sender].push(reportId);

        emit ReportSubmitted(reportId, wallet, msg.sender, reason, evidence);
    }

    function updateStatus(uint256 reportId, Status status) external onlyOwner {
        if (reports[reportId].id == 0) revert ReportNotFound();
        if (status == Status.Pending) revert InvalidStatus();

        reports[reportId].status = status;
        emit ReportStatusUpdated(reportId, status);
    }

    function getReport(uint256 reportId) external view returns (Report memory) {
        if (reports[reportId].id == 0) revert ReportNotFound();
        return reports[reportId];
    }

    function getReportIdsByWallet(address wallet) external view returns (uint256[] memory) {
        return reportsByWallet[wallet];
    }

    function getReportIdsByReporter(address reporter) external view returns (uint256[] memory) {
        return reportsByReporter[reporter];
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert Unauthorized();

        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }
}
